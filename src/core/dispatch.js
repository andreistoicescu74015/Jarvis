import { parse } from './parse.js';
import { checkScope, sameUser } from './scope.js';
import { createAdmins } from './admins.js';
import { createActivation } from './activation.js';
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

/**
 * The capabilities a command receives.
 *
 * @typedef {Object} Ctx
 * @property {string} command                              Invoked command name.
 * @property {string[]} args                               Positional arguments.
 * @property {string} rest                                 Raw argument string.
 * @property {string} text                                 Full message text.
 * @property {'private'|'group'|'community'} level         Conversation level.
 * @property {string} sender                               Sender id.
 * @property {string} chatId                               Conversation id.
 * @property {string[]} mentions                           Ids @mentioned in the message (naming people).
 * @property {boolean} isAdmin                             Sender is a Jarvis admin.
 * @property {import('./registry.js').Command[]} commands  Registered commands (for help/man).
 * @property {(text: string) => void} reply                Queue a line to send back.
 * @property {(token: string) => string} resolveUser       Canonicalize a typed person id (mention/number) for storage/match.
 * @property {(token: string) => boolean} [forgetIdentity]  Drop a person's stored LID<->PN mapping (identity repair; platform capability).
 * @property {(id: string) => boolean} isSelf              True if the id is the bot itself (its trigger name or own id forms).
 * @property {import('../store/index.js').ScopedStore} [store] Per-conversation scoped KV (when configured).
 * @property {{ exists: () => boolean, list: () => { id: string, fixed: boolean }[], add: (id: string) => boolean, remove: (id: string) => string, claim: () => boolean }} admins  The admin list (the `admin` command).
 * @property {{ isActive: (id: string) => boolean, activate: (id: string) => Promise<boolean>, deactivate: (id: string) => boolean, list: () => string[] }} [activation] Per-group activation (when a store is configured).
 * @property {{ kb: object, editor: { propose: (text: string) => object, confirm: () => object, drop: () => boolean, undo: () => object }, cal: () => { weeks: object[], today: string }, labelOf: (key: string) => string }} [kb] The knowledge base and its editor, bound to this person and chat (when a store is configured).
 * @property {import('./log.js').Logger} log               Structured logger (never posts to chat).
 * @property {{ shutdown?: () => void, restart?: () => void, logout?: () => void, wipe?: () => void }} [lifecycle] Process lifecycle controls (injected per platform).
 * @property {() => Promise<{ id: string, name: string }[]>} listGroups  Groups the bot is in (platform capability; empty off a group platform).
 * @property {{ add: (when: string, text: string) => object, addNatural: (input: string) => object, list: () => object[], listAll: () => object[], cancel: (id: string) => object }} [scheduler] Schedule a message to post later, bound to this chat (when a scheduler is configured); `listAll` spans every chat.
 */

/**
 * Build the message handler that parses `<prefix> <command>`, enforces the activation gate and the
 * command's `scope`, then dispatches. A command's error is caught, so one bad command never crashes
 * the bot. Returns a `handle(msg)` for `createApp`.
 *
 * @param {import('./registry.js').Registry} registry
 * @param {{ prefix?: string, admins?: string[], store?: import('../store/index.js').Store, log?: import('./log.js').Logger, match?: (a: string, b: string) => boolean, lifecycle?: object, resolveUser?: (token: string) => string, forgetIdentity?: (token: string) => boolean, listGroups?: () => Promise<{ id: string, name: string }[]>, send?: (target: string, text: string) => unknown, scheduler?: { add: (job: object) => object, list: (chatId: string) => object[], cancel: (id: string, chatId: string) => object }, ai?: { translate: (input: { text: string, tools: object[] }) => Promise<{ commands: Array<{ command: string, args: object }> } | null> }, aiDailyCap?: number, aiProvider?: object, requireActivation?: boolean }} [opts]
 *   `admins` are the fixed admins (from the environment); they cannot be removed from chat.
 * @returns {((msg: import('./app.js').InboundMessage) => Promise<string | undefined>) & { chatRemoved: (chatId: string) => void }}
 *   The message handler, plus `chatRemoved(chatId)` - the platform's removal hook (the bot was kicked
 *   from a chat): deactivate it and run the same teardown `groups deactivate` performs.
 */
export function createDispatcher(registry, { prefix = 'jarvis', admins: seeds = [], store, log = nullLogger, match, lifecycle, resolveUser, forgetIdentity, listGroups, send, scheduler, ai, aiDailyCap = 0, aiProvider, requireActivation = false } = {}) {
  const admins = createAdmins({ seeds, match: match ?? sameUser, store });
  const activation = store ? createActivation(store) : null;
  // Token accounting for every model call (per chat + global), so an admin can see what the AI layer
  // costs. Storage-only; a safe no-op without a store.
  const aiUsage = store ? createAiUsage(store) : null;
  const canon = resolveUser ?? ((token) => String(token ?? '').trim());
  const kb = store?.kb;
  const today = () => dayOf(Date.now());
  const editor = kb ? createEditor(kb, { isAdmin: admins.isAdmin, today }) : null;

  // Activating a group authorizes it and announces it there once. Idempotent: re-activating an
  // already-active group does nothing.
  const activationNotice = () =>
    [b('Jarvis is active here.'), `Type ${code(`${prefix} help`)} to see what I can do.`].join('\n');

  async function activateGroup(id, by) {
    if (!activation || !activation.activate(id, by)) return false; // no activation, or already active
    if (send) await send(id, activationNotice());
    return true;
  }

  // Teardown of one chat's footprint, shared by `groups deactivate` and the platform's removal hook
  // (`handle.chatRemoved`), so the two paths can never drift apart.
  function teardownChat(id) {
    scheduler?.clearChat(id); // stop the chat's scheduled messages, so a teardown truly silences it
    if (store) {
      store.clearNamespace(`group:${id}`); // and wipe the chat's own data
      store.clearNamespace(`community:${id}`);
    }
  }
  function deactivateGroup(id) {
    if (!activation) return false;
    const was = activation.deactivate(id);
    if (was) teardownChat(id); // idempotent: deactivating an already-inactive group changes nothing
    return was;
  }

  // Translate a natural-language request via the AI client (best-effort). Returns the resolved command
  // CHAIN, each step a canonical command line ready to dispatch through every guard; empty when AI is
  // off or the call fails. AI can never reach a command the caller could not have typed by hand.
  async function aiResolve(request, scopeCtx, context) {
    const tools = toolCatalog(registry.all(), scopeCtx);
    if (!tools.length) return [];
    // Daily AI budget (hard cap): once the day's tokens reach the cap, stop calling the model until the
    // next server-local day - the deterministic bot keeps working. Off when aiDailyCap <= 0.
    if (aiUsage && !aiUsage.allows(aiDailyCap)) {
      log.info('ai: daily token cap reached - skipping the model call', { context, cap: aiDailyCap });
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
    if (aiUsage && result?.usage) aiUsage.record(context, result.usage); // account the tokens this call cost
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
  async function aiSuggest(request, scopeCtx, context) {
    const chain = await aiResolve(request, scopeCtx, context);
    if (!chain.length) return null;
    const lines = chain.map((s) => code(`${prefix} ${s.line}`)).join(' ; ');
    return `Did you mean: ${lines}? Type it to run.`;
  }

  async function handle(msg) {
    const parsed = parse(msg.text, prefix, { addressed: msg.addressed });
    if (!parsed) return undefined; // not addressed to the bot

    const { command, args, rest } = parsed;
    const level = msg.level ?? 'private';
    const sender = msg.sender ?? '';
    const chatId = msg.chatId ?? 'cli';
    const ownNs = `${level}:${chatId}`;
    // AI token accounting key: every private chat shares one bucket, so per-person rows never pile up.
    const usageKey = level === 'private' ? 'private' : chatId;
    // The only role: a Jarvis admin, in every chat. WhatsApp's own group-admin flag grants nothing.
    const isAdmin = admins.isAdmin(sender);
    // The bot itself, by its trigger name or its own id forms - so a command can refuse
    // to act on it (e.g. making the bot an admin would be meaningless).
    const self = msg.self ?? [];
    const isSelf = (id) => {
      if (!id || id === '*') return false;
      const s = String(id);
      return s.toLowerCase() === prefix.toLowerCase() || self.some((x) => (match ?? sameUser)(s, x));
    };

    // Per-group activation gate: a group is silent until an admin activates it (`jarvis groups
    // activate`), so Jarvis acts in a group only where an admin authorized it - even if someone else
    // added the bot there. An admin's `groups` command passes even in an inactive group, so activation
    // can be done from inside. Private chats are never gated: anyone can talk to Jarvis there. Opt-in
    // via requireActivation (off for the dev CLI and unit tests); fully suppressed (no reply).
    if (
      requireActivation &&
      activation &&
      level !== 'private' &&
      !activation.isActive(chatId) &&
      !(isAdmin && command === 'groups')
    ) {
      log.info('inactive group: not activated', { chatId, command, sender });
      return undefined;
    }

    if (!command) return `Try ${code(`${prefix} help`)}.`;

    // `capable` is message-scoped but command-independent, so it is built once and shared by every
    // command run below (a single typed command, or each step of an AI chain).
    const capable = { store, kb, activation, scheduler, lifecycle, aiUsage, admins };

    // Run ONE already-resolved command: its scope and capability checks, then execute it. Returns
    // the reply (or a refusal), or undefined when it produced nothing. Shared by the typed path and
    // EACH step of an AI-translated chain, so every command - however it arrived - passes the same guards.
    async function runOne(cmd, command, args, rest, aiLine) {
      // Bootstrap: while Jarvis has no admin at all, `admin claim` is the one admin-scoped action
      // anyone may run - it is how the first admin is made. The command itself requires a private chat.
      const bootstrap = command === 'admin' && (args[0] ?? '').toLowerCase() === 'claim' && !admins.exists();
      const scoped = bootstrap ? { ok: true } : checkScope(cmd.scope, { isAdmin });
      if (!scoped.ok) return `Not allowed: ${scoped.reason}.`;
      if (cmd.requires?.some((cap) => !capable[cap])) return "I can't do that in this chat.";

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
        commands: registry.all(),
        reply: (text) => replies.push(text),
        store: store ? store.scoped(ownNs) : undefined,
        admins: {
          exists: () => admins.exists(),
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
        activation: activation
          ? {
              isActive: (id) => activation.isActive(id),
              activate: (id, by = sender) => activateGroup(id, by),
              deactivate: (id) => deactivateGroup(id),
              list: () => activation.list(),
            }
          : undefined,
        // AI accounting (read-only, for the `ai` command): the cumulative summary, today's spend
        // (tokens + requests) vs the configured daily cap, the provider's documented limits (static,
        // from the composition root), and the last provider throttle seen.
        aiUsage: aiUsage
          ? {
              summary: () => aiUsage.summary(usageKey),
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
        // No `send` here on purpose: unattended output must go through the scheduler and the
        // activation-gated deliver path, so a command cannot post into a chat that gate would refuse.
        // The dispatcher keeps its own `send` for the activation announce.
        scheduler: scheduler
          ? {
              add: (when, text) => scheduler.add({ chatId, createdBy: sender, when, text }),
              addNatural: (input) => scheduler.addNatural({ chatId, createdBy: sender, input }),
              list: () => scheduler.list(chatId),
              // Every chat's pending jobs (unbound to this chat on purpose - it answers "what will
              // Jarvis post anywhere").
              listAll: () => scheduler.listAll?.() ?? [],
              cancel: (id) => scheduler.cancel(id, chatId),
              clear: () => scheduler.clearChat(chatId),
              setEnabled: (id, on) => scheduler.setEnabled(id, chatId, on),
              setEnabledAll: (on) => scheduler.setEnabledAll(chatId, on),
            }
          : undefined,
        // `reset`: wipe THIS chat's data - its own namespace and its scheduled messages.
        resetContext: store
          ? () => {
              store.clearNamespace(ownNs);
              if (scheduler) scheduler.clearChat(chatId);
            }
          : undefined,
      };

      try {
        const result = await cmd.run(ctx);
        if (isMisuse(result)) {
          // The command could not interpret the arguments. On the typed path, offer a best-effort AI
          // suggestion of what the user likely meant (never auto-run); on an AI-chain step, or with no
          // AI, just surface the usage text.
          if (!aiLine && ai) {
            const request = rest ? `${command} ${rest}` : command;
            const suggestion = await aiSuggest(request, { isAdmin }, usageKey);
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

    // As typed on a phone: `anunț` is `anunt` and `da!` is `da`.
    const known = registry.get(command) ?? registry.get(fold(command).replace(/[.,!?]+$/, ''));
    const question = rest ? `${command} ${rest}` : command;
    // `ai`, `da` and `nu` take no arguments, and they are also how a Romanian sentence starts ("ai linkul
    // de drive?"): with more words after them they are not the command.
    const sentence = rest && isEverydayWord(command);
    if (known && !sentence) return runOne(known, command, args, rest); // a known command: run it directly

    // Not a command: a question for the knowledge base, before any guess at a mistyped command.
    const reply = kb ? answer(question, kb, { today: today() }) : undefined;
    if (reply) return reply;

    // A near-miss of a real command (a typo): suggest the correction deterministically - no LLM, and it
    // pre-empts the AI translation branch below (so a typo never costs a model call). Suggest, never
    // auto-run: a mistyped sensitive command (e.g. `logout`) must not fire, and the line is rebuilt with
    // the corrected name plus the original args, so it is ready to send.
    const guess = closest(command, registry.all().map((c) => c.name));
    if (guess) return `Did you mean ${code(`${prefix} ${guess}${rest ? ` ${rest}` : ''}`)}? Type it to run.`;

    // Not a known command, but the user addressed Jarvis. With an AI client, map the natural-language
    // request onto one or more commands (a chain) and run each through runOne - the model only
    // proposes; every guard applies per step, and a sensitive command is suggested, not auto-run. The
    // reply leads with the command(s) it understood, so the user sees exactly what ran.
    if (ai) {
      const request = rest ? `${command} ${rest}` : command;
      const chain = await aiResolve(request, { isAdmin }, usageKey);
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

  // Platform hook: the bot was REMOVED from a chat (kicked, or the group was deleted). Same teardown
  // as a deactivation - nothing may keep firing into, or stay silently armed for a later re-add of, a
  // chat the bot is no longer in - but unconditional: it also covers a chat with no activation entry
  // (activation not required), which `deactivate` alone would skip.
  handle.chatRemoved = (chatId) => {
    activation?.deactivate(chatId);
    teardownChat(chatId);
  };
  return handle;
}
