import { NAME, parse } from './parse.js';
import { checkScope, sameUser } from './scope.js';
import { createAdmins } from './admins.js';
import { nullLogger } from './log.js';
import { code, esc } from './format.js';
import { closest } from './closest.js';
import { dayOf } from '../kb/calendar.js';
import { answer, namesOf } from '../kb/answer.js';
import { DRAFT_SCHEMA, draftToSource, instructions, isStatement, unclearTargets } from '../kb/draft.js';
import { createEditor } from '../kb/edit.js';
import { fold } from '../kb/fold.js';
import { labeller } from '../kb/present.js';
import { isQuestionWord, isSmallTalk, languageOf, WORDS } from '../kb/words.js';

/**
 * The capabilities a command receives.
 *
 * @typedef {Object} Ctx
 * @property {string[]} args                               Positional arguments.
 * @property {string} rest                                 Raw argument string.
 * @property {'private'|'group'} level                     Where the message was sent.
 * @property {string} sender                               Sender id.
 * @property {string} chatId                               Conversation id.
 * @property {string[]} mentions                           Ids @mentioned in the message (naming people).
 * @property {boolean} isAdmin                             Sender is an admin; the owner is one.
 * @property {boolean} isOwner                             Sender is the owner, who alone chooses the admins and controls the bot itself.
 * @property {import('./registry.js').Command[]} commands  Registered commands, for `help`.
 * @property {(token: string) => string} resolveUser       Canonicalize a typed person id (mention/number) for storage/match.
 * @property {(id: string) => boolean} isSelf              True if the id is the bot itself (its trigger name or own id forms).
 * @property {{ hasOwner: () => boolean, isOwner: (id: string) => boolean, list: () => { id: string, owner: boolean, at?: number, used?: boolean }[], add: (id: string) => boolean, remove: (id: string) => boolean, claim: () => boolean }} admins  Who the owner and the admins are (the `admin` command).
 * @property {{ kb: object, editor: { propose: (text: string) => object, proposeCalendar: (calendar: object, source: string) => object, confirm: () => object, drop: () => boolean, undo: () => object }, cal: () => { weeks: object[], today: string }, labelOf: (key: string) => string, draft?: (text: string) => Promise<{ source?: string, questions?: string[], unreachable?: boolean }> }} [kb] The knowledge base and its editor, bound to this person and chat (when a store is configured). `draft` turns plain language into statements, when a language model is configured.
 * @property {{ shutdown?: () => void, restart?: () => void, logout?: () => void, wipe?: () => void }} [lifecycle] Process lifecycle controls (injected per platform).
 * @property {{ lastCopy: () => string | undefined, credits?: () => Promise<{ left?: number, problem?: string }> }} [server]  What only the running bot knows: the day of the last daily copy, and whether GitHub Copilot answers.
 */

/**
 * Build the message handler that parses `jarvis <command>`, enforces the command's `scope`, then
 * dispatches. It answers in every chat a message reaches it from, and every chat works on the same data.
 * A command's error is caught, so one bad command never crashes the bot. Returns a `handle(msg)` for
 * `createApp`.
 *
 * @param {import('./registry.js').Registry} registry
 * @param {{ owner?: string, store?: import('../store/index.js').Store, log?: import('./log.js').Logger, match?: (a: string, b: string) => boolean, lifecycle?: object, resolveUser?: (token: string) => string, server?: Ctx['server'], locked?: boolean, accountOf?: (id: string) => string, ask?: ReturnType<import('../ai/copilot.js').createCopilot>['ask'] }} [opts]
 *   `owner` is the one from the environment; without it the first `admin claim` takes the role. `ask` is the
 *   language model, which only the plain language of an admin reaches.
 * @returns {(msg: import('./app.js').InboundMessage) => Promise<string | undefined>}
 */
export function createDispatcher(registry, { owner = '', locked = false, store, log = nullLogger, match, accountOf, lifecycle, resolveUser, server, ask } = {}) {
  const admins = createAdmins({ owner, locked, match: match ?? sameUser, accountOf, store });
  if (!admins.hasOwner()) log.warn('no owner yet: the first person to send `admin claim` in a private chat becomes the owner');
  const canon = resolveUser ?? ((token) => String(token ?? '').trim());
  const kb = store?.kb;
  const today = () => dayOf(Date.now());
  const editor = kb ? createEditor(kb, { isAdmin: admins.isAdmin, accountOf, today }) : null;

  /** What an admin wrote in plain words, as statements. Nothing is saved by it. */
  async function draft(text) {
    const system = instructions({ today: today(), weeks: kb.calendar().weeks, entries: kb.heads(), aliases: kb.aliases() });
    // Asked again once when the answer cannot be read: the model does not answer the same way every time.
    for (let tries = 0; tries < 2; tries++) {
      const answer = await ask({ system, prompt: text, schema: DRAFT_SCHEMA });
      if (!answer) return { unreachable: true };
      // Somebody else may have saved something while the model was reading.
      const known = { today: today(), entries: kb.heads(), names: namesOf(kb), calendar: kb.calendar(), labelOf: labeller(kb) };
      const read = draftToSource(answer, { ...known, text });
      if (read) return { ...read, questions: [...read.questions, ...unclearTargets(text, read.source, known)] };
      log.warn('kb: the model gave statements that cannot be read');
    }
    return {};
  }

  async function handle(msg) {
    const parsed = parse(msg.text);
    if (!parsed) return undefined; // not for the bot

    const { command, args, rest, text: question } = parsed;
    const level = msg.level ?? 'private';
    const sender = msg.sender ?? '';
    const chatId = msg.chatId ?? 'cli';
    const who = { by: accountOf?.(sender) || sender, chatId }; // the number of a person can change, and the account stays
    // The same in every chat. WhatsApp's own group-admin flag grants nothing.
    const isAdmin = admins.isAdmin(sender);
    const isOwner = admins.isOwner(sender);
    if (isAdmin) admins.wrote(sender);
    // The bot itself, by its trigger name or its own id forms - so a command can refuse
    // to act on it (e.g. making the bot an admin would be meaningless).
    const self = msg.self ?? [];
    const isSelf = (id) => {
      if (!id) return false;
      const s = String(id);
      return s.toLowerCase() === NAME || self.some((x) => (match ?? sameUser)(s, x));
    };

    if (!command) return `${WORDS.ro.ask}\n${WORDS.en.ask}`;

    const can = (need) => (need.startsWith('lifecycle.') ? lifecycle?.[need.slice(10)] : { kb }[need]);
    const allowed = (cmd) => checkScope(cmd.scope, { isAdmin, isOwner }).ok;

    // Run one known command: check its scope and capabilities, then execute it. Returns the reply or a
    // refusal, or undefined when it produced nothing.
    async function runOne(cmd) {
      // Bootstrap: while Jarvis has no owner, `admin claim` is the one admin-scoped action anyone may
      // run - it is how the owner is made. The command itself requires a private chat.
      const bootstrap = cmd.name === 'admin' && (args[0] ?? '').toLowerCase() === 'claim' && !admins.hasOwner();
      const scoped = bootstrap ? { ok: true } : checkScope(cmd.scope, { isAdmin, isOwner });
      if (!scoped.ok) return `Not allowed: ${scoped.reason}.`;
      if (cmd.requires?.some((need) => !can(need))) return "I can't do that here.";

      const ctx = {
        args,
        rest,
        level,
        sender,
        chatId,
        // The bot's own id forms are dropped: when the bot is addressed by @mention, its own jid
        // is among `mentionedJid` (often first), and a command naming a person (e.g. `admin add`)
        // must take the named person, not the bot.
        mentions: (msg.mentionedJid ?? []).filter((id) => !isSelf(id)),
        isAdmin,
        isOwner,
        commands: registry.all(),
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
                propose: (text) => editor.propose(who, text),
                proposeCalendar: (calendar, source) => editor.proposeCalendar(who, calendar, source),
                confirm: () => editor.confirm(who),
                drop: () => editor.drop(who),
                undo: () => editor.undo(who),
              },
              cal: () => ({ ...kb.calendar(), today: today() }),
              labelOf: labeller(kb),
              draft: ask && draft,
            }
          : undefined,
        resolveUser: canon,
        isSelf,
        server,
        // Done after the reply is sent, or nobody would hear that it was understood.
        lifecycle: Object.fromEntries(Object.entries(lifecycle ?? {}).map(([name, run]) => [name, () => { msg.after = run; }])),
      };

      try {
        return await cmd.run(ctx);
      } catch (err) {
        // The reason stays in the log, because it could leak internals. That it failed is said, because
        // silence after `yes` reads as saved.
        log.error(`command "${command}" failed`, { error: err?.message ?? String(err), level });
        return 'Something went wrong with that, and nothing was changed. The log on the server has the reason.';
      }
    }

    // As typed on a phone: `Yes!` is `yes`. The words everybody needs are accepted in Romanian too.
    // A run of marks is tried only from its start: from each mark, thousands of dots would take seconds.
    const typed = fold(command).replace(/(?<![.,!?])[.,!?]+$/, '');
    const known = registry.get({ da: 'yes', nu: 'no', ajutor: 'help' }[typed] ?? typed);
    if (known && (known.takes?.(args, registry.all()) ?? true)) return runOne(known);

    if (isAdmin && kb && isStatement(question)) {
      return `To change what is saved, start with ${code('jarvis save')}, such as ${code(`jarvis save ${esc(question.split('\n')[0])}`)}.`;
    }

    // Not a command: a question for the knowledge base.
    const reply = kb ? answer(question, kb, { today: today() }) : undefined;
    if (reply) return reply;

    if (known && allowed(known)) return `${code(`jarvis ${known.name}`)} does not go with those words. ${code(`jarvis help ${known.name}`)} explains it.`;

    // A near-miss of a real command, when it is the only word: suggest the correction and never run it, because
    // a mistyped `logout` must not fire. A question word is no typo: "unde" (where) is one letter from `undo`.
    const guess = rest || isQuestionWord(typed) ? null : closest(command, registry.all().filter(allowed).map((c) => c.name));
    if (guess) return `Did you mean ${code(`jarvis ${guess}`)}? Type it to run.`;

    const w = WORDS[languageOf(question)];
    if (isSmallTalk(question)) return w.ask;
    return kb && !kb.heads().length ? w.empty : w.unknown;
  }

  return handle;
}
