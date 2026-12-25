import { greetingIn, NAME, parse } from './parse.js';
import { isInScope, sameUser } from './scope.js';
import { createAdmins } from './admins.js';
import { nullLogger } from './log.js';
import { code, esc } from './format.js';
import { closest } from './closest.js';
import { nameFrom } from './registry.js';
import { dayOf } from '../kb/calendar.js';
import { answer, namesOf } from '../kb/answer.js';
import { nameAsked } from '../kb/asked.js';
import { DRAFT_SCHEMA, draftToSource, instructions, isStatement, promptOf, statementsOf, unclearTargets, withoutFields, wordsIn } from '../kb/draft.js';
import { createEditor } from '../kb/edit.js';
import { fold } from '../kb/fold.js';
import { introText, namesIn } from '../kb/intro.js';
import { labeller, waitingText } from '../kb/present.js';
import { doubtText, onlyAdminsText, remarkOn } from '../kb/remarks.js';
import { newsText } from '../kb/report.js';
import { isAgreement, isAsking, isRefusal, requestIn, withoutLanguage } from '../kb/requests.js';
import { isConsent, isQuestionWord, isSure, languageIn, sayIn, smallTalkIn, spokenIn, WORDS } from '../kb/words.js';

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
 * @property {{ hasOwner: () => boolean, isOwner: (id: string) => boolean, list: () => { id: string, owner: boolean, at?: number, used?: boolean }[], add: (id: string, named?: string) => boolean, remove: (id: string) => boolean, claim: () => boolean }} admins  Who the owner and the admins are (the `admin` command).
 * @property {{ kb: object, editor: { propose: (text: string, opts?: { isDrafted?: boolean, said?: Said[] }) => object, proposeCalendar: (calendar: object, source: string) => object, ask: (said: Said[], expires?: number) => void, confirm: () => object, drop: () => { source?: string, isDrafted?: boolean, said?: Said[] } | undefined, waiting: () => object | undefined, undo: () => object }, cal: () => { weeks: object[], today: string, lang: string }, labelOf: (key: string) => string, draft?: (said: Said[]) => Promise<{ source?: string, questions?: string[], unreachable?: boolean }> }} [kb] The knowledge base and its editor, bound to this person and chat (when a store is configured). `draft` turns plain language into statements, when a language model is configured.
 * @property {boolean} [isAnswer]                          For `save`: these words answer a question about a change, or correct the change that was shown.
 * @property {{ shutdown?: () => void, restart?: () => void, logout?: () => void, wipe?: () => void }} [lifecycle] Process lifecycle controls (injected per platform).
 * @property {{ lastCopy: () => string | undefined, credits?: () => Promise<{ left?: number, problem?: string }> }} [server]  What only the running bot knows: the day of the last daily copy, and whether GitHub Copilot answers.
 */

/** @typedef {{ text: string, shown?: string }} Said  One message of an admin about a change, and what Jarvis answered to it. */

/** The words that show a language when they stand where a command does. A plain object would also have "constructor". */
const NAMED = new Map([['da', 'ro'], ['nu', 'ro'], ['ajutor', 'ro'], ['help', 'en']]);

/** Said when a message could not be answered. Always in both languages, because the language itself can be what failed. */
const FAILED = 'Ceva nu a mers, așa că nu pot răspunde. Motivul e în jurnalul de pe server.\nSomething went wrong, so I cannot answer. The log on the server has the reason.';

/**
 * Build the message handler that parses `jarvis <command>`, enforces the command's `scope`, then
 * dispatches. It answers in every chat a message reaches it from, and every chat works on the same data.
 * An error is caught, logged and said, so one bad message never crashes the bot. Returns a `handle(msg)` for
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

  /** What an admin wrote in plain words, in one message or in several, as statements. Nothing is saved by it. @param {Said[]} said */
  async function draft(said, lang) {
    const system = instructions({ today: today(), weeks: kb.calendar().weeks, entries: kb.heads(), aliases: kb.aliases(), isInParts: said.length > 1 });
    const text = said.map((part) => part.text).reverse().join('\n'); // what was said last counts first
    // Asked again once when the answer cannot be read: the model does not answer the same way every time.
    for (let tries = 0; tries < 2; tries++) {
      const answer = await ask({ system, prompt: promptOf(said), schema: DRAFT_SCHEMA });
      if (!answer) return { unreachable: true };
      // Somebody else may have saved something while the model was reading.
      const known = { today: today(), entries: kb.heads(), names: namesOf(kb), calendar: kb.calendar(), labelOf: labeller(kb), lang };
      const read = draftToSource(answer, { ...known, text });
      // After a correction the old words would raise the same doubts again.
      if (read) return { ...read, questions: [...read.questions, ...(said.length > 1 ? [] : unclearTargets(text, read.source, known))] };
      log.warn('kb: the model gave statements that cannot be read');
    }
    return {};
  }

  /** Log an error with the place in the code where it began. What the person wrote is not logged. */
  const logError = (what, err, level) => log.error(what, { error: err?.message ?? String(err), stack: err?.stack, level });

  async function handle(msg) {
    const parsed = parse(msg.text);
    if (!parsed) return undefined; // not for the bot
    try {
      return await answerTo(msg, parsed);
    } catch (err) {
      logError('a message could not be answered', err, msg.level ?? 'private');
      return FAILED; // silence would look like a bot that is down
    }
  }

  async function answerTo(msg, parsed) {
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
    const known = registry.get(nameFrom(typed));
    const waiting = isAdmin ? editor?.waiting(who) : undefined;
    const waits = !!waiting?.steps;
    const isName = (text) => isAdmin && !!kb && namesOf(kb).some((n) => n.form === fold(text));
    const isCommand = !!known && (known.takes?.(args, { commands: registry.all(), waits, isName }) ?? true);

    // A sentence is answered in its own language. A command and the fixed form show none, and neither does "atlas":
    // they get the one this person wrote in last.
    const words = isCommand ? (known.name === 'save' ? statementsOf(rest) : '') : question;
    const isFixed = isStatement(words, kb);
    const isSentence = !isFixed && !(isCommand && !words);
    const after = /^(\w+)\W*$/.exec(fold(rest))?.[1]; // the word after the command, when there is only one
    const asksHelp = !!known && known.name !== 'help' && !!after && nameFrom(after) === 'help'; // "undo help"
    const named = NAMED.get(asksHelp ? after : typed);
    // The names of the commands and of the fields are English for everybody.
    const sentence = isSentence ? withoutFields(known?.name === typed ? rest : question) : '';
    const own = ((isCommand || asksHelp) && named) || spokenIn(sentence) || named || spokenIn(greetingIn(msg.text));
    if (own) spoken.set(who.by, own);
    const theirs = own ?? spoken.get(who.by) ?? languageIn(isFixed ? wordsIn(words) : sentence); // "atlas meeting" is English from somebody new
    const lang = theirs ?? (isSentence ? 'ro' : 'en');
    const say = sayIn(lang);
    // For a line that must be understood: somebody whose language is not known yet gets both.
    const both = (en, ro) => (theirs ? say(en, ro) : `${ro}\n${en}`);
    const cal = () => ({ ...kb.calendar(), today: today(), lang });
    const about = { say, level, isAdmin, kb: kb && { kb, cal, labelOf: labeller(kb) } };

    if (!command) return introText({ ...about, isKnown: !!theirs });

    const can = (need) => (need.startsWith('lifecycle.') ? lifecycle?.[need.slice(10)] : { kb }[need]);
    const isAllowed = (cmd) => isInScope(cmd.scope, { isAdmin, isOwner });

    // Run one known command: check its scope and capabilities, then execute it. Returns the reply or a
    // refusal, or undefined when it produced nothing. `more`: other words than those of the message.
    async function runOne(cmd, more = {}) {
      // Bootstrap: while Jarvis has no owner, `admin claim` is the one admin-scoped action anyone may
      // run - it is how the owner is made. The command itself requires a private chat.
      const bootstrap = cmd.name === 'admin' && (args[0] ?? '').toLowerCase() === 'claim' && !admins.hasOwner();
      if (!bootstrap && !isAllowed(cmd)) {
        if (cmd.scope.owner) return both('Only my owner can do that.', 'Doar proprietarul meu poate face asta.');
        if (['save', 'undo', 'admin'].includes(cmd.name)) return onlyAdminsText(both);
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
          add: (id, named) => admins.add(id, sender, named),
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
                ask: (said, expires) => editor.ask(who, said, expires),
                drop: () => editor.drop(who),
                waiting: () => editor.waiting(who),
                undo: () => editor.undo(who),
              },
              cal,
              labelOf: about.kb.labelOf,
              draft: ask && ((said) => draft(said, lang)),
            }
          : undefined,
        resolveUser: canon,
        isSelf,
        server,
        // Done after the reply is sent, or nobody would hear that it was understood.
        lifecycle: Object.fromEntries(Object.entries(lifecycle ?? {}).map(([name, run]) => [name, () => { msg.after = run; }])),
        ...more,
      };

      try {
        return await cmd.run(ctx);
      } catch (err) {
        // The reason stays in the log, because it could leak internals. That it failed is said, because
        // silence after `yes` reads as saved. The error can also come after the save, so an admin is told where to look.
        logError(`command "${cmd.name}" failed`, err, level);
        return say(
          `Something went wrong with that.${isAdmin ? ` ${code('jarvis list')} shows what is saved now.` : ''} The log on the server has the reason.`,
          `Ceva nu a mers.${isAdmin ? ` ${code('jarvis list')} arată ce e salvat acum.` : ''} Motivul e în jurnalul de pe server.`,
        );
      }
    }

    const asksForLink = /^link\b.*$/i.test(question); // as a statement it has a second line
    const isTyped = isAdmin && !isCommand && isFixed && !asksForLink; // the fixed form, without `save`
    const request = kb && !nameAsked(question, namesOf(kb)) && requestIn(question, isAdmin, { isTyped });

    if (waiting && !question.includes('?')) {
      const isReply = ['yes', 'no'].includes(known?.name);
      // "Cancel" and "wrong" can be the answer to a question, so only words that give up drop one.
      if (!isCommand && isRefusal(question) && (waits || /\b(?:never ?mind|forget|renunt|las)/.test(fold(question)))) return runOne(registry.get('no'), { args: [], rest: '' });
      if (isAnswerTo(waiting, isReply)) {
        const reply = await runOne(registry.get('save'), { rest: question, isAnswer: true });
        if (reply) return reply; // or it was no answer after all
      }
    }
    if (asksHelp) return runOne(registry.get('help'), { args: [known.name], rest: known.name });
    // Other words for a command, such as "stop" and "delete everything", count after `save` too, where nothing else
    // would be made of them.
    const meant = (!isCommand || known.name === 'save') && commandMeant(known?.name === 'save' ? rest : question);
    if (meant?.name === 'help') return runOne(meant, { args: [], rest: '' });
    if (meant && isAdmin) {
      if (!isAllowed(meant)) return runOne(meant); // says who can
      const it = code(`jarvis ${meant.name}`);
      return both(`The command for that is ${it}. ${code(`jarvis help ${meant.name}`)} explains it.`, `Comanda pentru asta e ${it}. ${code(`jarvis ajutor ${meant.name}`)} o explică.`);
    }
    if (isCommand) return runOne(known);

    /** The command that a whole message has other words for. A name that is saved comes first. */
    function commandMeant(text) {
      if (text.length > 100) return undefined;
      const wish = fold(text).replace(/[\s.?!]+$/, '').replace(/^(?:please|te rog) | (?:please|pls|te rog)$/g, '');
      const isSaved = () => !!kb && (namesOf(kb).some((n) => n.form === wish) || kb.heads().some((e) => e.key.endsWith(`/${wish}`)));
      const found = registry.all().find((c) => c.meant?.test(wish));
      return found && !isSaved() ? found : undefined;
    }

    /** Whether the message goes on from what waits: it corrects the change, or answers the question about one. */
    function isAnswerTo({ steps, isDrafted }, isReply) {
      const isNo = known?.name === 'no';
      const isSettled = isNo && fold(rest).split(/\W+/).some(isSure); // "no, it is confirmed" says what is wrong
      const isAlone = (isConsent(rest) && !isSettled) || (isNo && isRefusal(rest)); // "no, thanks", "nu, e greșit"
      if (steps) return isDrafted && (isReply ? !isAlone : !isCommand && request === 'change' && !isTyped && !isAgreement(question));
      if (isReply) return known.name === 'yes' || !!rest;
      const isThanks = ['thanks', 'bye'].includes(smallTalkIn(question)) && !isAgreement(question);
      return !isCommand && [undefined, 'change'].includes(request) && !isTyped && !isAsking(question) && !isThanks;
    }

    // Not a command: a question for the knowledge base.
    const remark = request === 'news' ? newsText(kb, cal(), about.kb.labelOf) : request && remarkOn(request, { question, level, isAdmin, isOwner, say, both });
    // "Can I write in English?" is only about Jarvis, and "can I write the report in English?" about the report too.
    const asked = request === 'language' ? withoutLanguage(question) : question;
    const isAnswered = !!remark && (['news', 'add'].includes(request) || isTyped || (request === 'language' && !!smallTalkIn(asked)));
    const reply = kb && !isAnswered ? answer(asked, kb, { today: today(), lang, isAside: !!remark }) : undefined;
    // An admin who asks something first, or answers "ok", would take their change as saved.
    const pending = waits ? waitingText(waiting, { labelOf: about.kb.labelOf, lang }) : '';
    if (waits && isAgreement(question)) return pending;
    return [remark, reply || (!remark && (await nothingFound())), reply && request === 'doubt' && doubtText(both), pending].filter(Boolean).join('\n\n');

    /** What to say to words that are no command and name nothing that is saved. */
    async function nothingFound() {
      if (known?.name === 'help') return runOne({ ...known, run: (ctx) => known.run({ ...ctx, args: [] }) }); // "help me", "ajutor te rog"
      if (known && isAllowed(known)) {
        // "No, at 10:00" after the 15 minutes, "da, e bine" when nothing waits: the command says so. While a question waits,
        // only words that agree stand for it. `yes` goes without its words, because it would only ask to leave them out.
        if (!waits && ['yes', 'no'].includes(known.name) && (!waiting || isConsent(rest))) return runOne(known, known.name === 'yes' ? { args: [], rest: '' } : {});
        return both(
          `I did nothing, because I do not understand the words after ${code(`jarvis ${typed}`)}. ${code(`jarvis help ${known.name}`)} explains it.`,
          `Nu am făcut nimic, pentru că nu înțeleg cuvintele de după ${code(`jarvis ${typed}`)}. ${code(`jarvis ajutor ${known.name}`)} arată cum se folosește.`,
        );
      }

      // A near-miss of a real command, when it is the only word: suggest the correction and never run it, because
      // a mistyped `logout` must not fire. A question word is no typo: "unde" (where) is one letter from `undo`.
      const guess = rest || isQuestionWord(typed) ? null : closest(command, registry.all().filter(isAllowed).map((c) => c.name));
      if (guess) return both(`Did you mean ${code(`jarvis ${guess}`)}? Then send that.`, `Ai vrut să scrii ${code(`jarvis ${guess}`)}? Atunci trimite asta.`);

      const w = WORDS[lang];
      const kind = smallTalkIn(question);
      if (kind === 'thanks' || kind === 'bye') return waits ? '' : kind === 'bye' ? w.bye : w.welcome;
      if (kind) return kind === 'dangling' ? `${w.forgot} ${w.aboutWhat(kb && esc(namesIn(about.kb)[0]))}` : introText({ ...about, isKnown: !!theirs });
      const line = kb && !kb.heads().length ? 'empty' : 'unknown';
      return both(WORDS.en[line], WORDS.ro[line]);
    }
  }

  return handle;
}
