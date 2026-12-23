import { fold } from './fold.js';
import { isAboutNews } from './words.js';

/**
 * What people ask of Jarvis that no entry can answer: to remind them, to tell them or others about a change, to change
 * something without the word `save`, how to change it, who can, who sees what they ask, whether it speaks their language,
 * or what is new. Said before the answer, or the answer would look like a yes.
 */

const READ = 1000; // characters of a message that are read, so that a very long one takes no time

const REMINDER = new RegExp(
  '\\b(?:remind\\w*|notify me|(?:send|write) me an? (?:message|text)|text me|let me (?:know (?:if|before)|forget)|' +
    '(?:re)?amintes\\w*|aminti(?:-?mi)?|memento\\w*|adu\\w*(?:-mi)? aminte|sa nu (?:ma lasi sa )?uit|sa ma anunti|anunta-ma|(?:pune|set)\\w*(?:-mi)? (?:o |un |an )?alarm\\w*|' +
    '(?:(?:scrie|trimite|da)-mi|sa[ -]?i?mi (?:scrii|trimiti|dai)) (?:si mie )?(?:un |o )?(?:mesaj|semn|notificare))\\b',
);

/** "Tell me when the room changes", "anunță-mă dacă se mută". "Tell me when it was moved" asks about the past. */
const WATCH = new RegExp(
  '\\b(?:(?:tell|notify|text|message|let) me|(?:zi|spune|scrie|trimite|da)-mi|anunta-ma|sa(?: ma| imi|[ -]mi) \\w+)\\b.* (?:when|if|once|cand|daca) .*' +
    '\\b(?:changes?|moves?|(?:is|are|gets?) (?:changed|moved|cancell?ed|confirmed|new)|(?:something|anything) new|se (?:va )?(?:schimb|mut|anul|confirm|modific)\\w*|(?:e|este) (?:schimbat|mutat|anulat|confirmat)\\w*|ceva nou)\\b',
);

/** "Tell the group", "spune-le tuturor", "did everybody get a message?". */
const TELL = new RegExp(
  '\\b(?:tell|notify|inform|announce|alert|warn|remind|message|let) (?:the (?:(?:whole|entire) )?(?:group|class|team|others|people)|everybody|everyone|them|others|people)\\b(?! \\d)|' +
    '\\b(?:the group|everybody|everyone|they|people)\\b.{0,20}\\b(?:a message|a notification|notified|informed|told)\\b|' +
    '\\b(?:anunt\\w*|amintes\\w*|spune|spuneti|spui|zi|scrie|scrii|trimite|trimiti)(?!-?mi\\b|-?ne\\b)(?:-(?:le|i))?\\b.{0,20}\\b(?:(?:pe|in) grup|grupul(?:ui)?|tuturor|toata lumea|pe toti|celorlalti|colegilor)\\b(?! \\d)',
);
/** "When are they told the results?" is about the results. */
const ABOUT = /^(?:(?:si|and|dar|but) )?(?:cand|unde|ce|care|cat\w*|when|where|what|which)\b/;

const TONGUE = '(?:english|engleza|engleste|romanian|romana|romaneste)';
/** "Do you speak English?", "in English, please", "poți să răspunzi în română?". */
const LANGUAGE = new RegExp(
  `\\b(?:speak|understand|vorbes\\w*|vorbiti|stii|intelegi)\\b.{0,10}\\b${TONGUE}\\b|\\b(?:answer|reply|write|say|translate|raspun\\w*|scri\\w*|spune\\w*|spui|traduc\\w*|tradu)\\b.{0,12}\\b(?:in|to) ${TONGUE}\\b|^(?:in ${TONGUE}|${TONGUE},? (?:please|pls|te rog))\\b.{0,8}$`,
);

/** "Mută examenul", "New: ...": a change told to Jarvis. */
const ORDER = /^(?:(?:noua?|new)\s*[:,]|(?:adaug[ai]|noteaza|salveaza|muta|schimba|modifica|actualizeaza|corecteaza|anuleaza|sterge|scoate|add|save|change|update|correct|move|reschedule|cancel|delete|remove)\b)/;
/** "The exam is now in Room 2": only from an admin, because everybody else can mean a question by it. */
const TOLD = /\b(?:se (?:muta|anuleaza|amana|schimba|modifica)|s-?a (?:mutat|anulat|amanat|schimbat|modificat|confirmat)|nu (?:se )?mai|de acum|(?:is|are) (?:now|cancell?ed|moved|postponed|confirmed)|moves? to|no longer|from now on)\b/;
const ASKS = /^(?:(?:si|and|dar|but|ok|pai) )?(?:cand|unde|ce|cine|cui|cum|cat\w*|care|de ce|mai|pot|poti|putem|when|where|what|who|why|how|which|is|are|do|does|did|will|can|has|have|was|were)\b/;
const WRONG = /\b(?:gresit\w*|gresea\w*|wrong|mistake|incorrect|nu e (?:corect|bine|buna)|not (?:correct|right)|correct (?:it|this)|(?:is|are) not .+ but|nu e .+ ci)\b/;

/**
 * "Cine e adminul?", "who can change this?", and the word alone. "When is the admin meeting?" is about a meeting, and "who is
 * responsible for the budget?" about the budget.
 */
const WHO = /\b(?:cine|cui|who|whom)\b.*\b(?:admin\w*|schimb\w*|modific\w*|corect\w*|salv\w*|scris|change|correct|changed|edit|saved?|wrote)\b|\badmin\w* (?:cine|who)\b|\bcontact\w*\b.*\badmin|^(?:admin\w*|contact)\W*$|^(?:pe )?(?:cine|who|whom)\b.*\b(?:owner|proprietar\w*|responsabil\w*|responsible|in charge|ask|intreb\w*)\W*$/;

/** "Cine vede ce te întreb?", "do you read our messages?", "can I ask you without the group seeing it?". */
const PRIVACY = new RegExp(
  '\\b(?:grup\\w*|group|others|ceilalti|altii|toti|everybody|everyone)\\b.{0,12}\\b(?:vad\\w*|vede|see|sees|seeing|read|reads|reading)\\b|\\bvad (?:si )?(?:toti|ceilalti|altii)\\b|\\bsa nu (?:vad\\w*|citeasc\\w*)\\b|\\bwithout the group\\b|' +
    '\\b(?:cine|who)\\b.{0,15}\\b(?:vede|vad|citeste|citesc|sees?|reads?)\\b.{0,20}\\b(?:ce|intrebar\\w*|mesaj\\w*|asta|what i|my|this|questions?|messages?)\\b|' +
    '\\b(?:vezi|citesti|asculti|pastrezi|salvezi|retii|you (?:see|read|reading|store|keep|save|listen\\w*|remember))\\b.{0,20}\\b(?:(?:tot )?ce (?:scri|vorbi|zic|intreb|spun)\\w*|mesaj\\w*|conversati\\w*|intrebari\\w*|our|messages?|questions?|chats?|conversations?|what (?:we|i))\\b',
);

/** "Cum fac pe cineva admin?", "make Maria an admin". */
const ROLE = /\b(?:make|add|remove|become|fac|faci|face|fa|fi[iu]?|devin\w*|adaug\w*|scot|scoate|sterg\w*|pun|pune)\b.*\badmin(?:ii?|ul|s)?\W*$|\bfa-?[ol]? admin\b/;

const HOW = /^(?:(?:si|and) )?(?:cum|how)\b.*\b(?:adaug\w*|salv\w*|schimb\w*|modific\w*|corect\w*|anulez\w*|sterg\w*|add|save|change|correct|edit|cancel|delete)\b/;

/**
 * @param {string} text  A message without the bot's name, which is no command.
 * @param {boolean} isAdmin
 * @returns {'tell'|'watch'|'reminder'|'language'|'change'|'how'|'privacy'|'who'|'news'|undefined}
 */
export function requestIn(text, isAdmin) {
  const said = fold(text.slice(0, READ)).trim();
  const isQuestion = said.includes('?');
  if (TELL.test(said) && !ABOUT.test(said)) return 'tell';
  if (WATCH.test(said)) return 'watch';
  if (REMINDER.test(said)) return 'reminder';
  if (LANGUAGE.test(said)) return 'language';
  if (ROLE.test(said)) return 'who';
  if ((ORDER.test(said) && !isQuestion) || WRONG.test(said) || (isAdmin && TOLD.test(said) && !isQuestion && !ASKS.test(said))) return 'change';
  if (HOW.test(said)) return 'how';
  if (PRIVACY.test(said)) return 'privacy';
  if (WHO.test(said)) return 'who';
  return isAboutNews(said) ? 'news' : undefined;
}
