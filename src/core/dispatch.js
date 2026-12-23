import { NAME, parse } from './parse.js';
import { isInScope, sameUser } from './scope.js';
import { createAdmins } from './admins.js';
import { nullLogger } from './log.js';
import { code, esc } from './format.js';
import { closest } from './closest.js';
import { dayOf } from '../kb/calendar.js';
import { answer, namesOf } from '../kb/answer.js';
import { DRAFT_SCHEMA, draftToSource, instructions, isStatement, unclearTargets } from '../kb/draft.js';
import { createEditor } from '../kb/edit.js';
import { fold } from '../kb/fold.js';
import { introText, namesIn } from '../kb/intro.js';
import { labeller } from '../kb/present.js';
import { newsText } from '../kb/report.js';
import { requestIn } from '../kb/requests.js';
import { isConsent, isQuestionWord, languageIn, sayIn, smallTalkIn, spokenIn, WORDS } from '../kb/words.js';

/**
 * The capabilities a command receives.
 *
 * @typedef {Object} Ctx
 * @property {string[]} args                               Positional arguments.
 * @property {string} rest                                 Raw argument string.
 * @property {'private'|'group'} level                     Where the message was sent.
 * @property {string} sender                               Sender id.
 * @property {string} chatId                               Conversation id.
 * @property {import('../kb/words.js').Lang} lang          The language the reply is in.
 * @property {<T>(en: T, ro: T) => T} say                  The one of the two that is in it.
 * @property {string[]} mentions                           Ids @mentioned in the message (naming people).
 * @property {boolean} isAdmin                             Sender is an admin; the owner is one.
 * @property {boolean} isOwner                             Sender is the owner, who alone chooses the admins and controls the bot itself.
 * @property {import('./registry.js').Command[]} commands  Registered commands, for `help`.
 * @property {(token: string) => string} resolveUser       Canonicalize a typed person id (mention/number) for storage/match.
 * @property {(id: string) => boolean} isSelf              True if the id is the bot itself (its trigger name or own id forms).
 * @property {{ hasOwner: () => boolean, isOwner: (id: string) => boolean, list: () => { id: string, owner: boolean, at?: number, used?: boolean }[], add: (id: string) => boolean, remove: (id: string) => boolean, claim: () => boolean }} admins  Who the owner and the admins are (the `admin` command).
 * @property {{ kb: object, editor: { propose: (text: string, opts?: { isDrafted?: boolean }) => object, proposeCalendar: (calendar: object, source: string) => object, confirm: () => object, drop: () => { source: string, isDrafted?: boolean } | undefined, undo: () => object }, cal: () => { weeks: object[], today: string, lang: string }, labelOf: (key: string) => string, draft?: (text: string) => Promise<{ source?: string, questions?: string[], unreachable?: boolean }> }} [kb] The knowledge base and its editor, bound to this person and chat (when a store is configured). `draft` turns plain language into statements, when a language model is configured.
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
  if (!admins.hasOwner()) log.warn('no owner yet: the first person to send `jarvis admin claim` in a private chat becomes the owner');
  const canon = resolveUser ?? ((token) => String(token ?? '').trim());
  const kb = store?.kb;
  const today = () => dayOf(Date.now());
  const editor = kb ? createEditor(kb, { isAdmin: admins.isAdmin, accountOf, today }) : null;
  const spoken = new Map(); // person -> the language they wrote in last

  /** What an admin wrote in plain words, as statements. Nothing is saved by it. */
  async function draft(text, lang) {
    const system = instructions({ today: today(), weeks: kb.calendar().weeks, entries: kb.heads(), aliases: kb.aliases() });
    // Asked again once when the answer cannot be read: the model does not answer the same way every time.
    for (let tries = 0; tries < 2; tries++) {
      const answer = await ask({ system, prompt: text, schema: DRAFT_SCHEMA });
      if (!answer) return { unreachable: true };
      // Somebody else may have saved something while the model was reading.
      const known = { today: today(), entries: kb.heads(), names: namesOf(kb), calendar: kb.calendar(), labelOf: labeller(kb), lang };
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

    // As typed on a phone: `Yes!` is `yes`. The words everybody needs are accepted in Romanian too.
    // A run of marks is tried only from its start: from each mark, thousands of dots would take seconds.
    const typed = fold(command).replace(/(?<![.,!?])[.,!?]+$/, '');
    const known = registry.get({ da: 'yes', nu: 'no', ajutor: 'help' }[typed] ?? typed);
    const waits = isAdmin && !!editor?.waits(who);
    const isName = (text) => isAdmin && !!kb && namesOf(kb).some((n) => n.form === fold(text));
    const isCommand = !!known && (known.takes?.(args, { commands: registry.all(), waits, isName }) ?? true);

    // A sentence is answered in its own language. A command and the fixed form show none, and neither does "atlas":
    // they get the one this person wrote in last.
    const isSentence = isCommand ? known.name === 'save' && !!rest && !isStatement(rest) : !isStatement(question);
    const named = { da: 'ro', nu: 'ro', ajutor: 'ro', help: 'en' }[typed];
    const own = (isCommand && named) || (isSentence && spokenIn(question)) || named;
    if (own) spoken.set(who.by, own);
    const theirs = own ?? spoken.get(who.by) ?? (isSentence ? languageIn(question) : undefined); // "atlas meeting" is English from somebody new
    const lang = theirs ?? (isSentence ? 'ro' : 'en');
    const say = sayIn(lang);
    // For a line that must be understood: somebody whose language is not known yet gets both.
    const both = (en, ro) => (theirs ? say(en, ro) : `${ro}\n${en}`);
    const cal = () => ({ ...kb.calendar(), today: today(), lang });
    const about = { say, level, isAdmin, kb: kb && { kb, cal, labelOf: labeller(kb) } };

    if (!command) return introText(about);

    const can = (need) => (need.startsWith('lifecycle.') ? lifecycle?.[need.slice(10)] : { kb }[need]);
    const isAllowed = (cmd) => isInScope(cmd.scope, { isAdmin, isOwner });
    // "Not allowed" alone sends people to the admins of the WhatsApp group, who may have no role here.
    const onlyAdmins = () => both(
      'Only my admins can change what I know, and they are not always those of the group. If something is wrong or missing, ask in the group who they are and tell one of them.',
      'Doar adminii mei pot schimba ce știu, și nu sunt mereu adminii grupului. Dacă ceva e greșit sau lipsește, întreabă în grup cine sunt și spune-i unuia dintre ei.',
    );

    // Run one known command: check its scope and capabilities, then execute it. Returns the reply or a
    // refusal, or undefined when it produced nothing.
    async function runOne(cmd) {
      // Bootstrap: while Jarvis has no owner, `admin claim` is the one admin-scoped action anyone may
      // run - it is how the owner is made. The command itself requires a private chat.
      const bootstrap = cmd.name === 'admin' && (args[0] ?? '').toLowerCase() === 'claim' && !admins.hasOwner();
      if (!bootstrap && !isAllowed(cmd)) {
        if (cmd.scope.owner) return both('Only my owner can do that.', 'Doar proprietarul meu poate face asta.');
        if (['save', 'undo', 'admin'].includes(cmd.name)) return onlyAdmins();
        return both(`Only my admins can send that. You can ask me, and ${code('jarvis help')} shows how.`, `Doar adminii mei pot trimite asta. Tu mă poți întreba: ${code('jarvis ajutor')} arată cum.`);
      }
      if (cmd.requires?.some((need) => !can(need))) return say("I can't do that here.", 'Nu pot face asta aici.');

      const ctx = {
        args,
        rest,
        level,
        sender,
        chatId,
        lang,
        say,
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
                propose: (text, opts) => editor.propose(who, text, opts),
                proposeCalendar: (calendar, source) => editor.proposeCalendar(who, calendar, source),
                confirm: () => editor.confirm(who),
                drop: () => editor.drop(who),
                undo: () => editor.undo(who),
              },
              cal,
              labelOf: about.kb.labelOf,
              draft: ask && ((text) => draft(text, lang)),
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
        return say(
          'Something went wrong with that, and nothing was changed. The log on the server has the reason.',
          'Ceva nu a mers și nu am schimbat nimic. Motivul e în jurnalul de pe server.',
        );
      }
    }

    if (isCommand) return runOne(known);

    // Not a command: a question for the knowledge base.
    const [first, ...more] = question.split('\n');
    const asksForLink = !more.length && /^link\b/i.test(first); // as a statement it has a second line
    const request = kb && (isAdmin && isStatement(question) && !asksForLink ? 'change' : requestIn(question, isAdmin));
    const remark = {
      tell: () => both(
        'I write to nobody by myself. If a group has to know something, ask me there, and everybody sees the answer.',
        'Nu scriu nimănui din proprie inițiativă. Dacă un grup trebuie să știe ceva, întreabă-mă acolo, și toți văd răspunsul.',
      ),
      language: () => both(
        'I answer in English or in Romanian, the language you write in. What my admins saved stays as they wrote it.',
        'Răspund în română sau în engleză, după cum îmi scrii. Ce au salvat adminii mei rămâne cum au scris ei.',
      ),
      watch: () => both(
        `I do not write when something changes: I only answer when somebody writes to me. ${code('jarvis what is new?')} shows the latest changes.`,
        `Nu scriu când se schimbă ceva: răspund doar când îmi scrie cineva. ${code('jarvis ce e nou?')} arată ultimele schimbări.`,
      ),
      reminder: () => both(
        'I send no reminders: I only answer when somebody writes to me. Set one on your phone.',
        'Nu trimit mementouri: răspund doar când îmi scrie cineva. Pune-ți unul pe telefon.',
      ),
      change: () => (isAdmin
        ? `${say('I changed nothing. To save a change, write', 'Nu am schimbat nimic. Ca să salvezi o schimbare, scrie')} ${code('save')} ${say('after my name:', 'după numele meu:')} ${code(`jarvis save ${esc(first)}`)}${more.length ? say(', with the other lines under it', ', cu celelalte rânduri sub el') : ''}.`
        : onlyAdmins()),
      how: () => (isAdmin ? say(`${code('jarvis help save')} shows how to save something or change it.`, `${code('jarvis ajutor save')} arată cum salvezi ceva sau cum schimbi ce e salvat.`) : onlyAdmins()),
      privacy: () => both(
        'I read only the messages that start with my name, and I do not store questions. In a group, everybody sees what you ask. Write to me in a private chat, and only you see it, and whoever has my phone.',
        'Citesc doar mesajele care încep cu numele meu și nu păstrez întrebările. În grup văd toți ce mă întrebi. Scrie-mi în privat, și vezi doar tu și cine are telefonul meu.',
      ),
      news: () => newsText(kb, cal(), about.kb.labelOf),
      who: () => (isAdmin ? !known && say(`${code('jarvis admin')} shows who the admins are, and ${code('jarvis help admin')} how the owner chooses them.`, `${code('jarvis admin')} arată cine sunt adminii, iar ${code('jarvis ajutor admin')} cum îi alege proprietarul.`) : onlyAdmins()),
    }[request]?.();
    const isAnswered = !!remark && (['language', 'news'].includes(request) || (request === 'change' && isStatement(question)));
    const reply = kb && !isAnswered ? answer(question, kb, { today: today(), lang, isAside: !!remark }) : undefined;
    // An admin who asks something first, or answers "ok", would take their change as saved.
    const pending = waits ? say(`Your change is not saved yet: send ${code('jarvis yes')} or ${code('jarvis no')}.`, `Schimbarea ta nu e salvată încă: trimite ${code('jarvis da')} sau ${code('jarvis nu')}.`) : '';
    return [remark, reply || (!remark && (await nothingFound())), pending].filter(Boolean).join('\n\n');

    /** What to say to words that are no command and name nothing that is saved. */
    async function nothingFound() {
      if (known?.name === 'help') return runOne({ ...known, run: (ctx) => known.run({ ...ctx, args: [] }) }); // "help me", "ajutor te rog"
      if (known && isAllowed(known)) {
        if (!waits && ['yes', 'no'].includes(known.name) && isConsent(rest)) return runOne(known); // "da, e bine", and nothing waits
        return say(
          `I did nothing, because I do not understand the words after ${code(`jarvis ${typed}`)}. ${code(`jarvis help ${known.name}`)} explains it.`,
          `Nu am făcut nimic, pentru că nu înțeleg cuvintele de după ${code(`jarvis ${typed}`)}. ${code(`jarvis ajutor ${known.name}`)} arată cum se folosește.`,
        );
      }

      // A near-miss of a real command, when it is the only word: suggest the correction and never run it, because
      // a mistyped `logout` must not fire. A question word is no typo: "unde" (where) is one letter from `undo`.
      const guess = rest || isQuestionWord(typed) ? null : closest(command, registry.all().filter(isAllowed).map((c) => c.name));
      if (guess) return say(`Did you mean ${code(`jarvis ${guess}`)}? Then send that.`, `Ai vrut să scrii ${code(`jarvis ${guess}`)}? Atunci trimite asta.`);

      const w = WORDS[lang];
      const kind = smallTalkIn(question);
      if (kind === 'thanks') return waits ? '' : w.welcome;
      if (kind) return kind === 'dangling' ? w.aboutWhat(kb && esc(namesIn(about.kb)[0])) : introText(about);
      const line = kb && !kb.heads().length ? 'empty' : 'unknown';
      return both(WORDS.en[line], WORDS.ro[line]);
    }
  }

  return handle;
}
