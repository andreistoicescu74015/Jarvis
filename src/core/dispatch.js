import { parse } from './parse.js';
import { checkScope, sameUser } from './scope.js';
import { createAdmins } from './admins.js';
import { createAiUsage } from './ai-usage.js';
import { nullLogger } from './log.js';
import { b, code, esc } from './format.js';
import { toolCatalog, toCommandLine } from './tools.js';
import { isMisuse } from './reply.js';
import { closest } from './closest.js';
import { dayOf } from '../kb/calendar.js';
import { answer } from '../kb/answer.js';
import { createEditor } from '../kb/edit.js';
import { fold } from '../kb/fold.js';
import { isEverydayWord } from '../kb/label.js';
import { labeller } from '../kb/present.js';

// Upper bound on how many commands one natural-language prompt may run. The model is the only
// non-deterministic input; cap the fan-out so a single request can never spray an unbounded number
// of state-changing commands (each still passes every guard, but the count itself is bounded).
const AI_MAX_CHAIN = 8;

// A private message that repeats the one before it within this time is an automatic reply on the other
// phone, and answering it would go on forever.
const REPEAT_MS = 60_000;

/**
 * The capabilities a command receives.
 *
 * @typedef {Object} Ctx
 * @property {string} command                              Invoked command name.
 * @property {string[]} args                               Positional arguments.
 * @property {string} rest                                 Raw argument string.
 * @property {string} text                                 Full message text.
 * @property {'private'|'group'} level                     Where the message was sent.
 * @property {string} sender                               Sender id.
 * @property {string} chatId                               Conversation id.
 * @property {string[]} mentions                           Ids @mentioned in the message (naming people).
 * @property {boolean} isAdmin                             Sender is an admin; the owner is one.
 * @property {boolean} isOwner                             Sender is the owner, who alone decides who the admins are.
 * @property {import('./registry.js').Command[]} commands  Registered commands (for help/man).
 * @property {(text: string) => void} reply                Queue a line to send back.
 * @property {(token: string) => string} resolveUser       Canonicalize a typed person id (mention/number) for storage/match.
 * @property {(token: string) => boolean} [forgetIdentity]  Drop a person's stored LID<->PN mapping (identity repair; platform capability).
 * @property {(id: string) => boolean} isSelf              True if the id is the bot itself (its trigger name or own id forms).
 * @property {{ hasOwner: () => boolean, isOwner: (id: string) => boolean, list: () => { id: string, owner: boolean }[], add: (id: string) => boolean, remove: (id: string) => boolean, claim: () => boolean }} admins  Who the owner and the admins are (the `admin` command).
 * @property {{ kb: object, editor: { propose: (text: string) => object, confirm: () => object, drop: () => boolean, undo: () => object }, cal: () => { weeks: object[], today: string }, labelOf: (key: string) => string }} [kb] The knowledge base and its editor, bound to this person and chat (when a store is configured).
 * @property {import('./log.js').Logger} log               Structured logger (never posts to chat).
 * @property {{ shutdown?: () => void, restart?: () => void, logout?: () => void, wipe?: () => void }} [lifecycle] Process lifecycle controls (injected per platform).
 * @property {() => Promise<{ id: string, name: string }[]>} listGroups  Groups the bot is in, to name a chat by more than its id (empty off a group platform).
 * @property {{ add: (when: string, text: string) => object, addNatural: (input: string) => object, list: () => object[], cancel: (id: string) => object, clear: () => number, setEnabled: (id: string, on: boolean) => object, setEnabledAll: (on: boolean) => number }} [scheduler] Messages to post later. A new one goes to this chat; the list is the same everywhere.
 */

/**
 * Build the message handler that parses `<prefix> <command>`, enforces the command's `scope`, then
 * dispatches. It answers in every chat a message reaches it from, and every chat works on the same data.
 * A command's error is caught, so one bad command never crashes the bot. Returns a `handle(msg)` for
 * `createApp`.
 *
 * @param {import('./registry.js').Registry} registry
 * @param {{ prefix?: string, owner?: string, store?: import('../store/index.js').Store, log?: import('./log.js').Logger, match?: (a: string, b: string) => boolean, lifecycle?: object, resolveUser?: (token: string) => string, forgetIdentity?: (token: string) => boolean, listGroups?: () => Promise<{ id: string, name: string }[]>, scheduler?: ReturnType<import('./scheduler.js').createScheduler>, ai?: { translate: (input: { text: string, tools: object[] }) => Promise<{ commands: Array<{ command: string, args: object }> } | null> }, aiDailyCap?: number, aiProvider?: object }} [opts]
 *   `owner` is the one from the environment; without it the first `admin claim` takes the role.
 * @returns {(msg: import('./app.js').InboundMessage) => Promise<string | undefined>}
 */
export function createDispatcher(registry, { prefix = 'jarvis', owner = '', store, log = nullLogger, match, lifecycle, resolveUser, forgetIdentity, listGroups, scheduler, ai, aiDailyCap = 0, aiProvider } = {}) {
  const admins = createAdmins({ owner, match: match ?? sameUser, store });
  if (!admins.hasOwner()) log.warn('no owner yet: the first person to send `admin claim` in a private chat becomes the owner');
  // Token accounting for every model call, so an admin can see what the AI layer costs. Storage-only; a
  // safe no-op without a store.
  const aiUsage = store ? createAiUsage(store) : null;
  const canon = resolveUser ?? ((token) => String(token ?? '').trim());
  const kb = store?.kb;
  const today = () => dayOf(Date.now());
  const editor = kb ? createEditor(kb, { isAdmin: admins.isAdmin, today }) : null;

  // Translate a natural-language request via the AI client (best-effort). Returns the resolved command
  // CHAIN, each step a canonical command line ready to dispatch through every guard; empty when AI is
  // off or the call fails. AI can never reach a command the caller could not have typed by hand.
  async function aiResolve(request, scopeCtx) {
    const tools = toolCatalog(registry.all(), scopeCtx);
    if (!tools.length) return [];
    // Daily AI budget (hard cap): once the day's tokens reach the cap, stop calling the model until the
    // next server-local day - the deterministic bot keeps working. Off when aiDailyCap <= 0.
    if (aiUsage && !aiUsage.allows(aiDailyCap)) {
      log.info('ai: daily token cap reached - skipping the model call', { cap: aiDailyCap });
      return [];
    }
    // Count the ATTEMPT before the call: throttled (429) and failed requests are real provider
    // requests too, and the requests/day view in `jarvis ai` exists for the days the provider rejects.
    if (aiUsage) aiUsage.noteCall();
    let result;
    try {
      // The translator is best-effort and must never crash the deterministic bot: the production
      // client swallows its own errors, but an injected/alternate one might throw - isolate it.
      result = await ai.translate({ text: request, tools });
    } catch (err) {
      log.error('ai: translation threw', { error: err?.message ?? String(err) });
      return [];
    }
    if (aiUsage && result?.usage) aiUsage.record(result.usage); // account the tokens this call cost
    if (aiUsage && result?.limit) aiUsage.noteLimit(result.limit); // remember a provider throttle (shown by `jarvis ai`)
    const proposals = Array.isArray(result?.commands) ? result.commands : [];
    const chain = [];
    for (const p of proposals) {
      let line;
      try {
        line = toCommandLine(registry.get(p.command), p.args);
      } catch {
        continue; // skip an incomplete proposal (a missing required argument)
      }
      const reparsed = parse(line, prefix, { addressed: true });
      const cmd = reparsed?.command ? registry.get(reparsed.command) : undefined;
      if (cmd) chain.push({ cmd, command: reparsed.command, args: reparsed.args, rest: reparsed.rest, line });
    }
    if (chain.length > AI_MAX_CHAIN) {
      log.info('ai: truncating an over-long command chain', { proposed: chain.length, cap: AI_MAX_CHAIN });
      return chain.slice(0, AI_MAX_CHAIN);
    }
    return chain;
  }

  // A KNOWN command that could not interpret its arguments (a `misuse` reply) - ask the model what the
  // user likely meant and return a one-line suggestion (never auto-run). Best-effort: null if AI is off
  // or nothing maps. Reuses aiResolve, so the suggestion is scope-filtered and canonical.
  async function aiSuggest(request, scopeCtx) {
    const chain = await aiResolve(request, scopeCtx);
    if (!chain.length) return null;
    const lines = chain.map((s) => code(`${prefix} ${s.line}`)).join(' ; ');
    return `Did you mean: ${lines}? Type it to run.`;
  }

  const lastSaid = new Map(); // private chat -> the last sentence that did not name the bot, and when

  async function handle(msg) {
    const parsed = parse(msg.text, prefix, { addressed: msg.addressed });
    if (!parsed) return undefined; // not addressed to the bot

    const { command, args, rest } = parsed;
    const level = msg.level ?? 'private';
    const sender = msg.sender ?? '';
    const chatId = msg.chatId ?? 'cli';
    // The same in every chat. WhatsApp's own group-admin flag grants nothing.
    const isAdmin = admins.isAdmin(sender);
    const isOwner = admins.isOwner(sender);
    // The bot itself, by its trigger name or its own id forms - so a command can refuse
    // to act on it (e.g. making the bot an admin would be meaningless).
    const self = msg.self ?? [];
    const isSelf = (id) => {
      if (!id || id === '*') return false;
      const s = String(id);
      return s.toLowerCase() === prefix.toLowerCase() || self.some((x) => (match ?? sameUser)(s, x));
    };

    if (!command) return `Try ${code(`${prefix} help`)}.`;

    // `capable` is message-scoped but command-independent, so it is built once and shared by every
    // command run below (a single typed command, or each step of an AI chain).
    const capable = { kb, scheduler, lifecycle, aiUsage, admins };

    // Run ONE already-resolved command: its scope and capability checks, then execute it. Returns
    // the reply (or a refusal), or undefined when it produced nothing. Shared by the typed path and
    // EACH step of an AI-translated chain, so every command - however it arrived - passes the same guards.
    async function runOne(cmd, command, args, rest, aiLine) {
      // Bootstrap: while Jarvis has no owner, `admin claim` is the one admin-scoped action anyone may
      // run - it is how the owner is made. The command itself requires a private chat.
      const bootstrap = cmd.name === 'admin' && (args[0] ?? '').toLowerCase() === 'claim' && !admins.hasOwner();
      const scoped = bootstrap ? { ok: true } : checkScope(cmd.scope, { isAdmin });
      if (!scoped.ok) return `Not allowed: ${scoped.reason}.`;
      if (cmd.requires?.some((cap) => !capable[cap])) return "I can't do that here.";

      // AI invocation (aiLine set): a SENSITIVE command - one that affects the bot itself or who runs
      // it, or destroys data (a destructive SUBCOMMAND like `schedule clear`) - is only ever suggested,
      // never auto-run. Checked AFTER the scope guard, so a command the caller could not run anyway
      // reports that, not a misleading suggestion. Typed directly it runs below (the typing IS the consent).
      if (aiLine) {
        const needsConfirm = typeof cmd.confirm === 'function' ? cmd.confirm(args) : !!cmd.confirm;
        if (needsConfirm) {
          return `That one changes things I shouldn't guess at. Type ${code(`${prefix} ${aiLine}`)} yourself to confirm.`;
        }
      }

      const replies = [];
      const ctx = {
        command,
        args,
        rest,
        text: msg.text,
        level,
        sender,
        chatId,
        // The bot's own id forms are dropped: when the bot is addressed by @mention, its own jid
        // is among `mentionedJid` (often first), and a command naming a person (e.g. `admin add`)
        // must take the named person, not the bot. Mirrors `stripBotMention` on the text.
        mentions: (msg.mentionedJid ?? []).filter((id) => !isSelf(id)),
        isAdmin,
        isOwner,
        commands: registry.all(),
        reply: (text) => replies.push(text),
        admins: {
          hasOwner: () => admins.hasOwner(),
          isOwner: (id) => admins.isOwner(id),
          list: () => admins.list(),
          add: (id) => admins.add(id, sender),
          remove: (id) => admins.remove(id),
          // Stored in the same canonical form `admin add` uses (a LID resolved toward the phone form
          // when known); matching bridges the two id spaces either way.
          claim: () => admins.claim(canon(sender)),
        },
        kb: kb
          ? {
              kb,
              editor: {
                propose: (text) => editor.propose({ by: sender, chatId }, text),
                confirm: () => editor.confirm({ by: sender, chatId }),
                drop: () => editor.drop({ by: sender, chatId }),
                undo: () => editor.undo({ by: sender, chatId }),
              },
              cal: () => ({ weeks: kb.weeks(), today: today() }),
              labelOf: labeller(kb),
            }
          : undefined,
        // AI accounting (read-only, for the `ai` command): the cumulative summary, today's spend
        // (tokens + requests) vs the configured daily cap, the provider's documented limits (static,
        // from the composition root), and the last provider throttle seen.
        aiUsage: aiUsage
          ? {
              summary: () => aiUsage.summary(),
              today: () => aiUsage.today(),
              todayCalls: () => aiUsage.todayCalls(),
              lastLimit: () => aiUsage.lastLimit(),
              cap: aiDailyCap,
              provider: aiProvider,
              available: !!ai,
            }
          : undefined,
        resolveUser: canon,
        // Identity repair (the `whoami forget` escape hatch): drop a person's stored LID<->PN mapping
        // so it re-learns fresh. Platform capability - absent where there is no identity store.
        forgetIdentity: forgetIdentity ?? undefined,
        isSelf,
        log,
        lifecycle,
        listGroups: listGroups ?? (() => []),
        // No `send` here on purpose: what is posted unattended goes through the scheduler.
        scheduler: scheduler && {
          ...scheduler,
          add: (when, text) => scheduler.add({ chatId, createdBy: sender, when, text }),
          addNatural: (input) => scheduler.addNatural({ chatId, createdBy: sender, input }),
        },
      };

      try {
        const result = await cmd.run(ctx);
        if (isMisuse(result)) {
          // The command could not interpret the arguments. On the typed path, offer a best-effort AI
          // suggestion of what the user likely meant (never auto-run); on an AI-chain step, or with no
          // AI, just surface the usage text.
          if (!aiLine && ai) {
            const request = rest ? `${command} ${rest}` : command;
            const suggestion = await aiSuggest(request, { isAdmin });
            if (suggestion) return `${result.text}\n${suggestion}`;
          }
          return result.text;
        }
        if (result != null && result !== '') replies.push(String(result));
      } catch (err) {
        // A command failure is logged internally and never surfaced in chat: it would be noise and
        // could leak internals. Any partial replies are dropped.
        log.error(`command "${command}" failed`, { error: err?.message ?? String(err), sender, level });
        return undefined;
      }
      return replies.length ? replies.join('\n') : undefined;
    }

    const named = msg.named !== false;
    const short = !rest.includes(' ') && !msg.text.includes('?');
    if (!named && !short) {
      const last = lastSaid.get(chatId);
      const at = Date.now();
      lastSaid.set(chatId, { text: msg.text, at });
      if (last?.text === msg.text && at - last.at < REPEAT_MS) return undefined;
    }

    // As typed on a phone: `anunț` is `anunt` and `da!` is `da`.
    const known = registry.get(command) ?? registry.get(fold(command).replace(/[.,!?]+$/, ''));
    const question = rest ? `${command} ${rest}` : command;
    // `ai`, `da` and `nu` take no arguments, and they are also how a Romanian sentence starts ("ai linkul
    // de drive?"): with more words after them they are not the command.
    const sentence = isEverydayWord(command) && (rest || (!named && !isAdmin));
    if (known && !sentence) return runOne(known, command, args, rest); // a known command: run it directly

    // Not a command: a question for the knowledge base, before any guess at a mistyped command.
    const reply = kb ? answer(question, kb, { today: today() }) : undefined;
    if (reply) return reply;

    // A near-miss of a real command (a typo): suggest the correction deterministically - no LLM, and it
    // pre-empts the AI translation branch below (so a typo never costs a model call). Suggest, never
    // auto-run: a mistyped sensitive command (e.g. `logout`) must not fire, and the line is rebuilt with
    // the corrected name plus the original args, so it is ready to send.
    const guess = named || isAdmin ? closest(command, registry.all().map((c) => c.name)) : null;
    if (guess) return `Did you mean ${code(`${prefix} ${guess}${rest ? ` ${rest}` : ''}`)}? Type it to run.`;

    // Nothing fits. Whoever called the bot by name is told so; "ok" and "mersi" in a private chat are not.
    if (!named && short) return undefined;

    // Not a known command, but the user addressed Jarvis. With an AI client, map the natural-language
    // request onto one or more commands (a chain) and run each through runOne - the model only
    // proposes; every guard applies per step, and a sensitive command is suggested, not auto-run. The
    // reply leads with the command(s) it understood, so the user sees exactly what ran.
    if (ai) {
      const request = rest ? `${command} ${rest}` : command;
      const chain = await aiResolve(request, { isAdmin });
      if (chain.length) {
        log.info('ai: translated a request', { to: chain.map((s) => s.line), sender });
        const understood = `${b('Understood:')} ${chain.map((s) => code(`${prefix} ${s.line}`)).join(' ; ')}`;
        const outs = [];
        for (const step of chain) {
          // Pass step.line so runOne can apply the sensitive-command guard (after its own scope
          // check) and, when it blocks, tell the user exactly what to type to run it.
          const out = await runOne(step.cmd, step.command, step.args, step.rest, step.line);
          if (out) outs.push(out);
        }
        return [understood, ...outs].join('\n');
      }
      return `I didn't catch a command in that. Try ${code(`${prefix} help`)} to see what I can do.`;
    }
    // Only a lone word reads as an attempted command. Anything longer is a sentence, and calling its
    // first word an unknown command ("Unknown command `cat`" for "cat e ceasul") is nonsense to the
    // reader - so a sentence gets the same friendly nudge the AI path gives when nothing maps.
    if (rest && kb?.heads().length) return `Nu am găsit nimic despre asta în anunțuri. ${code(`${prefix} help`)} arată ce știu să fac.`;
    if (rest) return `I didn't catch a command in that. Try ${code(`${prefix} help`)} to see what I can do.`;
    return `Unknown command ${code(esc(command))}. Try ${code(`${prefix} help`)}.`;
  }

  return handle;
}
