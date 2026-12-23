import { code } from '../core/format.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, OTHER_WORDS } from './label.js';

/**
 * The words answers are made of, in the two languages people write in. The names of the commands and of the fields
 * are in English only.
 *
 * @typedef {'en'|'ro'} Lang
 * @typedef {[en: string, ro: string]} Said  One text in both languages, the way `ctx.say` takes it.
 */

export const WORDS = {
  en: {
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    every: 'every',
    hour: ', ',
    tbd: 'date not set yet',
    week: ['week', 'weeks'],
    group: ['group', 'groups'],
    when: 'When',
    due: 'Due',
    where: 'Where',
    for: 'For',
    points: 'Points',
    cancelled: 'CANCELLED',
    past: 'past',
    tentative: 'not confirmed, ',
    confirmed: 'confirmed, ',
    updated: 'updated on',
    next: 'next on',
    nothing: 'Nothing is saved',
    about: 'about',
    during: 'for',
    on: 'on',
    in: 'in',
    or: 'or',
    known: 'What I know about',
    deadlines: 'deadlines',
    pause: (days) => `There is a break, ${days}.`,
    everyWeek: 'Every week:',
    isWeek: (week) => `It is ${week}.`,
    noWeek: (next) => `This week has no number.${next ? ` Next is ${next}.` : ''}`,
    person: 'Nothing is saved about who that is.',
    price: 'Nothing is saved about the price.',
    place: 'No place is saved.',
    deadline: 'No deadline is saved.',
    meaning: 'Confirmed means that it is settled. Not confirmed means that it can still change, so ask again before the day.',
    allSure: 'Nothing that is saved is marked as not confirmed.',
    homework: `${code('jarvis what deadlines are there?')} shows the deadlines.`,
    some: (shown, all, isOfDays) => `These are ${shown} of ${all}. To see the others, ${isOfDays ? 'ask about fewer days or about one thing' : 'say more exactly what you need'}.`,
    unknown: `I found nothing about that. Send ${code('jarvis help')} to see what I know about.`,
    empty: 'Nothing is saved yet.',
    welcome: 'Anytime.',
    aboutWhat: (name) => `I do not remember the question before this one. Say what it is about too${name ? `, such as ${code(`jarvis what do you know about ${name}?`)}` : '.'}`,
  },
  ro: {
    days: ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'],
    months: ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'],
    every: 'în fiecare',
    hour: ', ora ',
    tbd: 'data nu este stabilită',
    week: ['săptămâna', 'săptămânile'],
    group: ['grupa', 'grupele'],
    when: 'Când',
    due: 'Termen',
    where: 'Unde',
    for: 'Pentru',
    points: 'Punctaj',
    cancelled: 'ANULAT',
    past: 'a trecut',
    tentative: 'neconfirmat, ',
    confirmed: 'confirmat, ',
    updated: 'actualizat pe',
    next: 'următoarea dată pe',
    nothing: 'Nu am nimic salvat',
    about: 'despre',
    during: 'pentru',
    on: 'pe',
    in: 'în',
    or: 'sau',
    known: 'Ce știu despre',
    deadlines: 'termene',
    pause: (days) => `Este pauză, ${days}.`,
    everyWeek: 'În fiecare săptămână:',
    isWeek: (week) => `Este ${week}.`,
    noWeek: (next) => `Săptămâna aceasta nu are număr.${next ? ` Urmează ${next}.` : ''}`,
    person: 'Nu am niciun nume salvat.',
    price: 'Nu am nimic salvat despre preț.',
    place: 'Nu am niciun loc salvat.',
    deadline: 'Nu am niciun termen salvat.',
    meaning: 'Confirmat înseamnă că e stabilit. Neconfirmat înseamnă că se mai poate schimba, așa că întreabă din nou înainte de ziua aceea.',
    allSure: 'Nimic din ce e salvat nu e trecut ca neconfirmat.',
    homework: `${code('jarvis ce termene sunt?')} arată termenele.`,
    some: (shown, all, isOfDays) => `Acestea sunt ${shown} din ${all}. Ca să le vezi și pe celelalte, ${isOfDays ? 'întreabă despre mai puține zile sau despre un singur lucru' : 'spune mai exact ce cauți'}.`,
    unknown: `Nu am găsit nimic despre asta. Scrie ${code('jarvis ajutor')} ca să vezi despre ce știu.`,
    empty: 'Încă nu e nimic salvat.',
    welcome: 'Oricând.',
    aboutWhat: (name) => `Nu țin minte întrebarea dinainte. Spune și despre ce e vorba${name ? `, de exemplu ${code(`jarvis ce știi despre ${name}?`)}` : '.'}`,
  },
};

// What a question is made of besides its subject: small words, and the verbs people ask with.
const ASKED_IN = {
  en:
    'is are was were be been the an and or not of to for on in at from by with about when where what who how which why please thanks sorry excuse hello hi hey there this that these next last my our your ' +
    'do does did can could would should will have has had get give find tell show know need want feel send start starts begin begins end ends happen happens happening going take takes place any anything some every each more much many also still yet open ' +
    'if then than here before after during since again just only very too out up off he she they them his her its their us me whom whose may might must let got been being new time date planned scheduled you now',
  ro:
    'e este sunt suntem era erau fi avem aveti aveam aveau are au vrea vreau vrem stie stii stiti stim poate pot putem puteti care cand unde cum cine cat cate cati cata ce la de din pe in cu sa se si sau nu despre pentru prin pana mai bun buna dar daca acum iar tot toate toti ' +
    'tu el ea noi voi eu imi iti mi ti ne va ma te asta acesta aceasta ala aia cumva oare rog scuze scuza scuzati mersi multumesc salut buna inca deja doar numai loc ora ' +
    'incepe incep termina tine tin afla gasesc gaseste gasim trimit trimite trimitem trebuie merge merg face fac facem faceti spune spui spuneti zi zici dai dati dau arata exista fiecare urmeaza programat programata programate stabilit stabilita stabilite urmatorul urmatoarea ultimul ultima ' +
    'am ai ati as fi fie fost voi vor cui catre dupa inainte intre fara aici acolo departe atunci asa cel cei cele ale unui unei niste vreun vreo nou noua noul noile data sigur sigura costa',
};
const SETS = { en: new Set(ASKED_IN.en.split(' ')), ro: new Set(ASKED_IN.ro.split(' ')) };
export const TIMES = {
  en: 'today tomorrow tonight yesterday week month day days monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december',
  ro: 'azi astazi maine poimaine ieri diseara saptamana sapt luna zi zile luni marti miercuri joi vineri sambata duminica lunea martea vinerea ianuarie februarie martie aprilie mai iunie iulie august septembrie octombrie noiembrie decembrie',
};
// The language also shows in the names of things: "atlas meeting" is an English question.
const NAMES = { en: ['deadlines', 'due'], ro: [] };
for (const { en, ro } of [...KINDS, ...OTHER_WORDS]) {
  NAMES.en.push(...en.filter((name) => !ro.includes(name)));
  NAMES.ro.push(...ro.filter((name) => !en.includes(name)));
}
const both = (wordsIn) => ({ en: new Set(wordsIn('en')), ro: new Set(wordsIn('ro')) });
const GREETED = {
  en: 'good morning afternoon evening night nice great understand explain ask english speak set tell remind reminder everybody everyone message group groups wrong news latest change changed updates miss missed',
  ro: 'seara dimineata noapte bine ajuta inteleg explica intreb romana romaneste vorbesti memento tuturor grupa grupei grupele grupul mesaj gresit gresita noutati schimbat schimbari modificari ratat pierdut',
};
const SPOKEN = both((lang) => `${TIMES[lang]} ${GREETED[lang]}`.split(' ').concat(...SETS[lang]));
const LANGUAGE = both((lang) => [...SPOKEN[lang], ...NAMES[lang]]);

/** Gives the one of two texts that is in a language. @param {Lang} [lang] */
export const sayIn = (lang) => (en, ro) => (lang === 'ro' ? ro : en);

/** The words that say nothing about the subject of a question, in both languages. */
export const SMALL_WORDS = [...SETS.en, ...SETS.ro];

/** Whether a folded word is one of them. */
export const isQuestionWord = (word) => SETS.en.has(word) || SETS.ro.has(word);

const setOf = (words) => new Set(words.split(' '));
const THANKS = setOf('ok okay bine foarte mult super bravo ms mersi merci multam multumesc multumim gata frumos thanks thx thank good nice great well much haha lol noapte night pa papa');
const GREETINGS = setOf('seara dimineata ziua noroc neata servus hei morning afternoon evening');
// The words of a message about the bot itself: "ce poți să faci?", "how does this work?".
const BOT = setOf('esti faci poti stii robot robotul bot botul functionezi functioneaza folosesc folosim foloseste ajuti ajuta ajutor help work works use used');
const CALLED = setOf('tu te you jarvis');
export const SMALL_TALK = new Set([...THANKS, ...GREETINGS, ...BOT, ...CALLED, 'pls']);
const ASKING = setOf('cand unde ora zi data sala room place cat cata cati cate care cine cui exact exacta precis when where time day date which who whom how why exactly restul celelalte celelalt altceva altele rest others other else more');
const SURE = setOf('sigur sigura confirmat confirmata sure certain confirmed');
// What else somebody writes who does not know yet how to ask: "I don't understand", "can I ask you in private?". Any of
// these can stand in what is saved, so they count only when nothing was found.
const UNSURE = setOf(
  'yes no i m s im don dont t online ask asking something question questions understand explain write private info information topic topics subject subjects list new made group chat everything summary overview real person human ' +
    'intreb intrebi ceva intrebare intrebari inteleg explici explica scriu scrie privat informatie informatii subiect subiecte materii lista facut pornit oprit grup grupul totul fa rezumat om omul persoana reala',
);

// "Ce mai e nou?", "did anything change?". Whoever missed something at a time asks about that time.
const NEWS = setOf('nou noua noi noutate noutati noutatile schimbat schimbari schimbarile modificat modificari modificarile adaugat ultimele recente recent new news changed change changes updated update updates added latest recently happened intamplat');
const MISSED = setOf('miss missed pierdut ratat');
/** "I was away for a week, what did I miss?" */
const AWAY = setOf('away absent sick ill busy offline while lipsit lipsita plecat plecata bolnav bolnava ocupat ocupata intrat citit');
/** "I am new here", "sunt nou în grup": they ask what this is. */
const NEWCOMER = /\b(?:i(?: a|['\u2019])m|we(?: a|['\u2019])re|sunt|suntem) (?:\w+ )?(?:new|nou[aei]?|noi)\b/;
const TIME = setOf(`${TIMES.en} ${TIMES.ro}`);

const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Whether a word asks how certain something is. */
export const isSure = (word) => SURE.has(word);

/** Whether nothing in a message says what it is about: "mersi", "hello", "ce poți să faci?". */
export const isSmallTalk = (text) => wordsOf(text).every((w) => isQuestionWord(w) || isEverydayWord(w) || SMALL_TALK.has(w) || isSure(w));

/** Whether a message asks what is new, or what changed, and names nothing: "ce mai e nou?", "did anything change this week?". */
export function isAboutNews(text) {
  const words = wordsOf(text);
  const has = (set) => words.some((w) => set.has(w));
  const isSince = /\b(?:since|de pe|din|de la)\b/.test(fold(text)); // "since 15 December"
  return !NEWCOMER.test(fold(text)) && (has(NEWS) || (has(MISSED) && (has(AWAY) || !has(TIME)))) && words.every((w) => isQuestionWord(w) || isEverydayWord(w) || [NEWS, MISSED, AWAY, TIME, SMALL_TALK, UNSURE].some((set) => set.has(w)) || (isSince && /^\d{1,2}$/.test(w)));
}

/**
 * What a message is that found nothing.
 *
 * @param {string} text
 * @returns {'thanks'|'dangling'|'bot'|undefined}  `dangling`: a question without what it is about, such as "și unde?".
 *   `bot`: a greeting, a question about the bot itself, or one of somebody who does not know how to ask. undefined: it
 *   has a word that is none of these.
 */
export function smallTalkIn(text) {
  const words = wordsOf(text);
  const has = (set) => words.some((w) => set.has(w));
  // "And the other 4?", after an answer that shows 10 of 14.
  if (!words.every((w) => isQuestionWord(w) || isEverydayWord(w) || [SMALL_TALK, ASKING, SURE, UNSURE, NEWS].some((set) => set.has(w)) || (/^\d{1,2}$/.test(w) && has(ASKING)))) return undefined;
  if (has(ASKING) || has(SURE)) return has(BOT) || has(CALLED) ? 'bot' : 'dangling';
  return has(THANKS) && !has(GREETINGS) && !has(BOT) ? 'thanks' : 'bot';
}

/** What somebody can write after a "yes" who wants nothing else. Any other word may be a correction: "da, fără oră", "da, la nouă". */
const AGREEING = setOf(
  'yes yeah yep ok okay it its is s that thats this all looks fine good great right correct perfect exactly definitely absolutely sure please pls thanks thank thx you very much can save confirm confirmed go ahead do jarvis ' +
    'da e este sunt asa asta o bine bun buna corect corecta exact sigur sigura desigur super foarte te rog mersi merci multumesc multumim multam mult gata poti sa salva salveaza salveaz salvezi salvati confirm confirma confirmat',
);

/** Whether the words after a "yes" only agree: "da, e bine", "yes please, save it". */
export const isConsent = (text) => wordsOf(text).every((w) => AGREEING.has(w)) && !/\bcorrect (?:it|this|that)\b/.test(fold(text));

/** The language a text shows more of, by the words in one of the two sets above; undefined when it shows none or both alike. */
function shownIn(text, sets) {
  const words = fold(text).replace(/\bi(?: a|['\u2019])m\b/g, 'is').split(/[^\p{L}]+/u); // "am" is also a Romanian word
  const isIn = { en: (w) => sets.en.has(w) || (w.length > 4 && w.endsWith('s') && sets.en.has(w.slice(0, -1))), ro: (w) => sets.ro.has(w) }; // "exams"
  const [en, ro] = ['en', 'ro'].map((lang) => words.filter(isIn[lang]).length);
  return en === ro ? undefined : en > ro ? 'en' : 'ro';
}

/** The language of a text, by its small words and the names of things. @returns {Lang | undefined} */
export const languageIn = (text) => shownIn(text, LANGUAGE);

/** The same without the names of things, because a Romanian can write "training" or "deadline". @returns {Lang | undefined} */
export const spokenIn = (text) => shownIn(text, SPOKEN);

/** The language of a question. One that does not show it ("atlas") counts as Romanian. @returns {Lang} */
export const languageOf = (text) => languageIn(text) ?? 'ro';
