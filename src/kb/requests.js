import { fold } from './fold.js';
import { isAboutNews } from './words.js';

/**
 * What people ask of Jarvis that no entry can answer: to remind them, to tell them or others about a change, to change
 * something without the word `save`, how to change it, who can, who sees what they ask, whether it speaks their language,
 * or what is new. `remarks.js` has what is said to each.
 */

const READ = 1000; // characters of a message that are read, so that a very long one takes no time

const SPAN = '(?:o|un|doua|trei|cateva|an?|one|two|three|\\d+) (?:de )?(?:zi|zile|or[ae]|saptaman\\w*|minute?|days?|hours?|weeks?|minutes)';
const REMINDER = new RegExp(
  '\\b(?:remind\\w*|notify me|(?:send|write) me an? (?:message|text)|text me|let me (?:know (?:if|before)|forget)|' +
    '(?:re)?amintes\\w*|aminti(?:-?mi)?|memento\\w*|adu\\w*(?:-mi)? aminte|sa nu (?:ma lasi sa )?uit|nu ma las\\w* sa uit|sa ma anunti|anunta-ma|(?:pune|set)\\w*(?:-mi)? (?:o |un |an )?(?:alarm|notific)\\w*|' +
    '(?:(?:scrie|trimite|da)-mi|sa[ -]?i?mi (?:scrii|trimiti|dai)) (?:si mie )?(?:un |o )?(?:mesaj|semn|notificare))\\b|' +
    `\\b(?:mi|ma \\w+i|me)\\b.{0,20}\\b(?:cu )?${SPAN} (?:mai )?(?:inainte|devreme|before|ahead|earlier|in advance)\\b`,
);

/** "Tell me when the room changes", "anunță-mă dacă se mută". "Tell me when it was moved" asks about the past. */
const WATCH = new RegExp(
  '\\b(?:(?:tell|notify|text|message|let) me|(?:zi|spune|scrie|trimite|da)-mi|anunta-ma|sa(?: ma| imi|[ -]mi) \\w+)\\b.* (?:when|if|once|cand|daca) .*' +
    '\\b(?:changes?|moves?|(?:is|are|gets?) (?:changed|moved|cancell?ed|confirmed|new)|(?:something|anything) new|se (?:va )?(?:schimb|mut|anul|confirm|modific)\\w*|(?:e|este) (?:schimbat|mutat|anulat|confirmat)\\w*|ceva nou)\\b',
);

const CROWD = '(?:studen\\w*|elevi\\w*|coleg\\w*|grup(?:ul\\w*|a|ei|elor|e)?|toti|toata lumea|lumea|tuturor|ceilalti|celorlalti|echip\\w*|oameni\\w*|participantii\\w*|participantilor)';
const PEOPLE = '(?:everybody|everyone|them|others|people|(?:(?:the|all|my) )+(?:whole |entire |other )?(?:group|class|team|others|people|students|colleagues|members|participants|chat))';
/** "Tell the group", "spune-le tuturor", "did everybody get a message?", "do the students know?". */
const TELL = new RegExp(
  `\\b(?:tell|notify|inform|announce|alert|warn|remind|message|let) (?:to )?${PEOPLE}\\b(?! \\d)|` +
    `\\b(?:send|post|forward|share|pass|write) (?:(?:it|this|that|a message|the \\w+) )?(?:on )?(?:to|in|with) ${PEOPLE}\\b|` +
    '\\b(?:the group|everybody|everyone|they|people|students|colleagues)\\b.{0,20}\\b(?:a message|a notification|notified|informed|told|find out|hear about)\\b|' +
    `\\b(?:do|does|will|did) ${PEOPLE.replace('them|', 'they|')} (?:already )?(?:know|hear|see (?:it|this|that))\\b|` +
    `(?<!\\b(?:ce|care) )\\b(?:anunt\\w*|informeaz\\w*|transmi\\w*|comunica|amintes\\w*|spune|spuneti|spui|zi|scrie|scrii|trimite|trimiti|posteaza|da|dai|pune|pui)(?!-?mi\\b|-?ne\\b|-?ma\\b)(?:-(?:le|i|l|o))?\\b.{0,20}\\b(?:(?:pe|in|la) )?${CROWD}\\b(?! \\d)|` +
    `\\b(?:stiu|stie|afla|aflat|aud)(?: (?:si|deja))? ${CROWD}\\b|\\b${CROWD} (?:nu )?(?:(?:mai|deja|au|a) )?(?:stiu|stie|afla|aflat)\\b`,
);
/** "When are they told the results?" is about the results. */
const ABOUT = /^(?:(?:si|and|dar|but) )?(?:cand|unde|ce|care|cat\w*|when|where|what|which)\b/;
/** "La ce oră dă examenul grupa mea?" is such a question too, but only when it is not Jarvis itself that is asked. */
const ABOUT_WHAT = /^(?:(?:si|and|dar|but) )?(?:de )?(?:la|pana|in|din|pe|pentru|cu|at|until|by|for|from|on) (?:cand|unde|ce|care|cat\w*|when|where|what|which)\b/;
/**
 * "La ce oră anunți grupa?", "at what time do you tell the group?": Jarvis itself is asked, and not when "îmi spui", which is
 * only for the one who asks. "Ne anunți" is for all of them when it is on the group. In "sunt anunțați" nobody is asked.
 */
const YOU_TELL = /(?<!\b(?:imi|mi|ma|ne(?!.* pe grup\b)) )\b(?:anunti|(?<!\b(?:sunt|sunteti|fost|fi) (?:\w+ )?)anuntati|spui|scrii|trimiti|transmiti|amintesti|(?:dai|pui) (?:un )?(?:mesaj|anunt)|(?:vei|veti|poti|puteti|ai|ati) (?:anunta\w*|spune|scrie|trimite|transmi\w*)|(?:(?:do|did|will|would|can|could) you|(?:are|were) you going to) (?:\w+ )?(?:tell|notify|inform|announce|alert|warn|remind|message|send|post|forward|share|pass|write|let))\b/;

const TONGUE = '(?:english|engleza|engleste|romanian|romana|romaneste)';
const SPEAK = '(?:speak|understand|vorbes\\w*|vorbiti|intelegi)';
const PUT = '(?:answer|reply|write|say|translate|raspun\\w*|scri\\w*|spune\\w*|spui|traduc\\w*|tradu)';
/** "Do you speak English?", "in English, please", "poți să răspunzi în română?". */
const LANGUAGE = new RegExp(
  `\\b${SPEAK} (?:(?:si|in|limba|any|also) )*${TONGUE}\\b|\\bstii (?:(?:si|limba) )*${TONGUE}\\W*$|\\b(?:what|which|ce|cate) (?:languages?|limbi?)\\b.{0,12}\\b(?:speak|know|understand|answer|vorbes\\w*|stii|intelegi|raspunzi)\\b|` +
    `^(?!(?:(?:si|and) )?(?:ce|cand|unde|care|what|when|where|which)\\b).*\\b${PUT}\\b.{0,12}\\b(?:in|to) ${TONGUE}\\b|^(?:in ${TONGUE}|${TONGUE},? (?:please|pls|te rog))\\b.{0,8}$`,
);

const OF_LANGUAGE = new RegExp(`^(?:${TONGUE}|${SPEAK}|${PUT}|languages?|limb[ai])$`);
/**
 * Such a question without the words that make it one. "Can I write the report in English?" is also about the report, and
 * not about the course named English, or about each text that has "write" in it. The other words stay as they were typed.
 */
export const withoutLanguage = (text) => text.replace(/[\p{L}\p{M}]+/gu, (word) => (OF_LANGUAGE.test(fold(word)) ? '' : word));

/** "Mută examenul", "New: ...": a change told to Jarvis. */
const ORDER = /^(?:(?:noua?|new)\s*[:,]|(?:adaug[ai]|noteaza|salveaza|muta|schimba|modifica|actualizeaza|corecteaza|anuleaza|sterge|scoate|add|save|change|update|correct|move|reschedule|cancel|delete|remove)\b)/;
/** "The exam is now in Room 2": only from an admin, because everybody else can mean a question by it. */
const TOLD = /\b(?:se (?:muta|anuleaza|amana|schimba|modifica)|s-?a (?:mutat|anulat|amanat|schimbat|modificat|confirmat)|nu (?:se )?mai|de acum|(?:is|are) (?:now|cancell?ed|moved|postponed|confirmed)|moves? to|no longer|from now on)\b/;
const ASKS = /^(?:(?:si|and|dar|but|ok|pai) )?(?:(?:tell|show) me|(?:spune|zi|arata)-mi|(?:(?:de )?(?:la|pana|in|din|pe|pentru|cu|at|until|by|for|from|on) )?(?:ce|cine|cand|care|what|which|when|whom)|unde|cui|cum|cat\w*|de ce|mai|pot|poti|putem|where|who|why|how|is|are|do|does|did|will|can|has|have|was|were)\b/;
const WRONG = /\b(?:gresit\w*|gresea\w*|wrong|mistake|incorrect|nu e (?:corect|bine|buna|adevarat)|not (?:correct|right|true)|(?<!\b(?:is|it|this|that) )(?:correct|change|fix) (?:it|this|that)|please (?:correct|change|fix)|not .+ but|nu e .+ ci)\b/;
/** "Sala nu e 310", "the exam is not in Room 2": the answer may be what they say is wrong. */
const DENIED = /\bnu (?:mai )?(?:e|este|sunt|are)\b|\b(?:is|are)(?: not|n.?t)\b/;

/**
 * "Cine e adminul?", "who can change this?", and the word alone. "When is the admin meeting?" is about a meeting, and "who is
 * responsible for the budget?" about the budget.
 */
const WHO = /\b(?:cine|cui|who|whom)\b.*\b(?:admin\w*|schimb\w*|modific\w*|corect\w*|salv\w*|scris|change|correct|changed|edit|saved?|wrote)\b|\badmin\w* (?:cine|who)\b|\bcontact\w*\b.*\badmin|^(?:admin\w*|contact)\W*$|^(?:pe )?(?:cine|who|whom)\b.*\b(?:owner|proprietar\w*|responsabil\w*|responsible|in charge|ask|intreb\w*)\W*$/;

/** "Cine vede ce te întreb?", "do you read our messages?", "can I ask you without the group seeing it?". */
const PRIVACY = new RegExp(
  '\\b(?:grup\\w*|group|others|ceilalti|altii|toti|everybody|everyone)\\b.{0,12}\\b(?:vad\\w*|vede|see|sees|seeing|read|reads|reading)\\b|\\b(?:vad|vede|citeste|citesc) (?:si )?(?:toti|ceilalti|altii|cineva|altcineva|lumea)\\b|\\bsa nu (?:vad\\w*|citeasc\\w*)\\b|\\bwithout the group\\b|' +
    '\\b(?:cine|who|anyone|anybody|someone|somebody)\\b.{0,15}\\b(?:vede|vad|citeste|citesc|sees?|reads?)\\b.{0,20}\\b(?:ce|intrebar\\w*|mesaj\\w*|asta|what i|my|this|questions?|messages?)\\b|' +
    '\\b(?:vezi|citesti|asculti|pastrezi|salvezi|retii|you (?:see|read|reading|store|keep|save|listen\\w*|remember))\\b.{0,20}\\b(?:(?:tot )?ce (?:scri|vorbi|zic|intreb|spun)\\w*|mesaj\\w*|conversati\\w*|intrebari\\w*|our|messages?|questions?|chats?|conversations?|what (?:we|i))\\b|' +
    '\\b(?:scri[ue]?|intreb|vorbi\\w*|vorbesc|write|ask|talk|message)\\b.{0,25}\\b(?:privat|private|privately)\\b|^(?:(?:is )?this|e|este|chatul) (?:asta )?(?:e )?privat[e]?\\W*$',
);

/** "Cum fac pe cineva admin?", "make Maria an admin", "add admin +40 712 345 678". */
const ROLE = /\b(?:make|add|remove|become|fac|faci|face|fa|fi[iu]?|devin\w*|adaug\w*|scot|scoate|sterg\w*|pun|pune)\b.*\badmin(?:ii?|ul|s)?[\s\d()+-]*\W*$|\bfa-?[ol]? admin\b/;

/** "Cum adaug un termen?" is only about Jarvis, and "cum schimb parola la wifi?" can also be about what is saved. */
const ADD = /^(?:(?:si|and) )?(?:cum|how)\b.*\b(?:adaug\w*|salv\w*|add|save)\b/;
const HOW = /^(?:(?:si|and) )?(?:cum|how)\b.*\b(?:schimb\w*|modific\w*|corect\w*|anulez\w*|sterg\w*|change|correct|edit|cancel|delete)\b/;

/**
 * @param {string} text  A message without the bot's name, which is no command.
 * @param {boolean} isAdmin
 * @param {{ isTyped?: boolean }} [opts]  `isTyped`: it is in the fixed form, without the word `save`.
 * @returns {'tell'|'watch'|'reminder'|'language'|'change'|'doubt'|'add'|'how'|'privacy'|'role'|'who'|'news'|undefined}
 *   `doubt`: somebody who is no admin says that something is not so.
 */
export function requestIn(text, isAdmin, { isTyped = false } = {}) {
  const said = fold(text.slice(0, READ)).trim();
  const isQuestion = said.includes('?');
  if (ROLE.test(said)) return 'role';
  if (isTyped) return 'change';
  if (TELL.test(said) && !ABOUT.test(said) && (!ABOUT_WHAT.test(said) || YOU_TELL.test(said))) return 'tell';
  if (WATCH.test(said)) return 'watch';
  if (REMINDER.test(said)) return 'reminder';
  if (LANGUAGE.test(said)) return 'language';
  if (ADD.test(said)) return 'add';
  if (HOW.test(said)) return 'how';
  if (/^(?:(?:si|and|dar|but) )?(?:pe )?(?:cine|cui|who|whom)\b/.test(said) && WHO.test(said) && !PRIVACY.test(said)) return 'who';
  const isTold = !isQuestion && !ASKS.test(said);
  if ((ORDER.test(said) && !isQuestion) || WRONG.test(said) || (isAdmin && TOLD.test(said) && isTold)) return 'change';
  if (PRIVACY.test(said)) return 'privacy';
  if (WHO.test(said)) return 'who';
  if (isAboutNews(said)) return 'news';
  return !isAdmin && isTold && (TOLD.test(said) || DENIED.test(said)) ? 'doubt' : undefined;
}

/** Whether a message begins the way a question does: "when is", "ce", "spune-mi". */
export const isAsking = (text) => ASKS.test(fold(text).trim());

/** Whether a text is made only of such phrases. Each is read once, from left to right, so a long text takes no longer. */
const hasOnly = (phrase) => (text) => {
  const said = fold(text).trim();
  phrase.lastIndex = 0;
  while (phrase.lastIndex < said.length) if (!phrase.test(said)) return false;
  return said !== '';
};

/** "Cancel", "renunță", "e greșit": what was shown is not wanted, and nothing says what is wrong with it. */
export const isRefusal = hasOnly(/(?:nu (?:e|este) (?:bine|ok|corect\w*|bun\w*|asa)|nu|no|nope|cancel|stop|drop(?: it)?|forget (?:about )?it|never ?mind|anuleaz\w*(?:-o)?|renunt\w*|las-?a?(?:-?o)?|(?:(?:e|este|it(?: i|.)s|that(?: i|.)s|is) )?(?:gresit\w*|wrong|incorrect|not (?:ok|good|right|correct)))(?:[\s,.!]+|$)/y);

/** "Așa e", "corect", "save it": what was shown is right, without the word that saves it. */
export const isAgreement = hasOnly(/(?:asa (?:e|este)|(?:(?:e|este|is|it(?: i|.)s|that(?: i|.)s|looks?|all) )?(?:bine|ok|okay|corect\w*|bun\w*|exact|perfect|right|correct|good|fine)|confirm\w*|save(?: (?:it|this|that))?|salveaz\w*(?: asta|-?o)?|go ahead|do it)(?:[\s,.!]+|$)/y);
