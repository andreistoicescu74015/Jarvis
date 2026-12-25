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
    at: ', ',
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
    tentative: 'NOT CONFIRMED',
    confirmed: 'confirmed, ',
    updated: 'updated on',
    next: 'next on',
    until: 'Until',
    after: 'after',
    nothing: 'Nothing is saved',
    about: 'about',
    during: 'for',
    on: 'on',
    in: 'in',
    or: 'or',
    known: 'What I know about',
    deadlines: 'deadlines',
    pause: (days, isOver) => `There ${isOver ? 'was' : 'is'} a break, ${days}.`,
    everyWeek: 'Every week:',
    isWeek: (week) => `It is ${week}.`,
    noWeek: (next, isFree) => `This week ${isFree ? 'is a break and ' : ''}has no number.${next ? ` Next is ${next}.` : ''}`,
    hasWeek: (n) => `${code(`jarvis what is on in week ${n}?`)} shows what it has.`,
    person: 'The name is not saved.',
    price: 'The price is not saved.',
    place: 'The place is not saved.',
    deadline: 'The deadline is not saved.',
    day: 'The day is not saved, only the week.',
    hour: 'The hour is not saved.',
    date: 'The date is not saved.',
    score: 'The points are not saved.',
    meaning: 'Confirmed means that it is settled. Not confirmed means that it can still change, so ask again before the day.',
    allSure: (whose) => `Nothing${whose || ' that is saved'} is marked as not confirmed.`,
    allOn: (whose) => `Nothing${whose || ' that is saved'} is marked as cancelled.`,
    notes: 'Read the notes too: they can say that one day is left out.',
    homework: `${code('jarvis what deadlines are there?')} shows the deadlines.`,
    some: (shown, all, days, { shown: names, hidden }) => `These are ${shown} of ${all}. ${
      days !== undefined ? `To see the others, ask about ${days && `fewer days, such as ${code(`jarvis what is on ${days}?`)}, or about `}one thing`
      : names.length === 1 ? `The other is ${names[0]}. Ask about it too`
      : `The others: ${names.join(', ')}${hidden ? ` and ${hidden} more` : ''}. Ask about one of them`
    }.`,
    unknown: `I did not understand that, or nothing is saved about it. ${code('jarvis help')} shows what I know about.`,
    empty: 'Nothing is saved yet.',
    welcome: 'Anytime.',
    bye: 'See you.',
    forgot: 'I do not remember the question before this one.',
    aboutWhat: (name) => `Say what it is about too${name ? `, such as ${code(`jarvis what do you know about ${name}?`)}` : '.'}`,
  },
  ro: {
    days: ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'],
    months: ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'],
    every: 'în fiecare',
    at: ', ora ',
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
    tentative: 'NECONFIRMAT',
    confirmed: 'confirmat, ',
    updated: 'actualizat pe',
    next: 'următoarea dată pe',
    until: 'Până pe',
    after: 'după',
    nothing: 'Nu am nimic salvat',
    about: 'despre',
    during: 'pentru',
    on: 'pe',
    in: 'în',
    or: 'sau',
    known: 'Ce știu despre',
    deadlines: 'termene',
    pause: (days, isOver) => `${isOver ? 'A fost' : 'Este'} pauză, ${days}.`,
    everyWeek: 'În fiecare săptămână:',
    isWeek: (week) => `Este ${week}.`,
    noWeek: (next, isFree) => `Săptămâna aceasta ${isFree ? 'e pauză și ' : ''}nu are număr.${next ? ` Urmează ${next}.` : ''}`,
    hasWeek: (n) => `${code(`jarvis ce avem în săptămâna ${n}?`)} arată ce are.`,
    person: 'Numele nu e salvat.',
    price: 'Prețul nu e salvat.',
    place: 'Locul nu e salvat.',
    deadline: 'Termenul nu e salvat.',
    day: 'Ziua nu e salvată, doar săptămâna.',
    hour: 'Ora nu e salvată.',
    date: 'Data nu e salvată.',
    score: 'Punctajul nu e salvat.',
    meaning: 'Confirmat înseamnă că e stabilit. Neconfirmat înseamnă că se mai poate schimba, așa că întreabă din nou înainte de ziua aceea.',
    allSure: (whose) => `Nimic${whose || ' din ce e salvat'} nu e trecut ca neconfirmat.`,
    allOn: (whose) => `Nimic${whose || ' din ce e salvat'} nu e trecut ca anulat.`,
    notes: 'Citește și notele: pot spune că într-o anumită zi nu se ține.',
    homework: `${code('jarvis ce termene sunt?')} arată termenele.`,
    some: (shown, all, days, { shown: names, hidden }) => `Acestea sunt ${shown} din ${all}. ${
      days !== undefined ? `Ca să vezi restul, întreabă despre ${days && `mai puține zile, de exemplu ${code(`jarvis ce avem ${days}?`)}, sau despre `}un singur lucru`
      : names.length === 1 ? `Mai este ${names[0]}. Întreabă și despre asta`
      : `Celelalte: ${names.join(', ')}${hidden ? ` și încă ${hidden}` : ''}. Întreabă despre unul din ele`
    }.`,
    unknown: `Nu am înțeles sau nu e nimic salvat despre asta. ${code('jarvis ajutor')} arată despre ce știu.`,
    empty: 'Încă nu e nimic salvat.',
    welcome: 'Oricând.',
    bye: 'Pe curând.',
    forgot: 'Nu țin minte întrebarea dinainte.',
    aboutWhat: (name) => `Spune și despre ce e vorba${name ? `, de exemplu ${code(`jarvis ce știi despre ${name}?`)}` : '.'}`,
  },
};

// What a question is made of besides its subject: small words, and the verbs people ask with.
const ASKED_IN = {
  en:
    'is are was were be been the an and or not of to for on in at from by with about when where what who how which why please thanks sorry excuse hello hi hey there this that these next last my our your ' +
    'do does did can could would should will have has had get give find tell show know need want feel send start starts begin begins end ends happen happens happening going long until take takes place any anything some every each more much many also still yet open ' +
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
  en: 'good morning afternoon evening night hi hello hey bye goodbye nice great understand explain ask english speak set tell remind reminder everybody everyone message group groups wrong news latest change changed updates miss missed',
  ro: 'seara dimineata noapte hei servus neata salut salutare noroc revedere curand bine ajuta inteleg explica intreb romana romaneste vorbesti memento tuturor grupa grupei grupele grupul mesaj gresit gresita noutati schimbat schimbari modificari ratat pierdut',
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
const THANKS = setOf('ok okay bine corect corecta perfect exact fine right correct foarte mult super bravo ms mersi merci multam multumesc multumim gata frumos thanks thx thank good nice great well much haha lol');
const BYE = setOf('noapte night pa papa bye goodbye revedere curand');
const GREETINGS = setOf('seara dimineata ziua noroc neata servus hei morning afternoon evening');
// The words of a message about the bot itself: "ce poți să faci?", "how does this work?".
const BOT = setOf('esti faci poti stii robot robotul bot botul functionezi functioneaza folosesc folosim foloseste ajuti ajuta ajutor help work works use used');
const CALLED = setOf('tu te you jarvis');
export const SMALL_TALK = new Set([...THANKS, ...BYE, ...GREETINGS, ...BOT, ...CALLED, 'pls']);
const ASKING = setOf('cand unde ora zi data sala room place cat cata cati cate care cine cui exact exacta precis dureaza when where time day date which who whom how long why exactly restul celelalte celelalt altceva altele rest others other else more');
const SURE = setOf('sigur sigura confirmat confirmata sure certain confirmed');
const OFF = setOf('anulat anulata cancelled canceled');
// What else somebody writes who does not know yet how to ask: "I don't understand", "can I ask you in private?". Any of
// these can stand in what is saved, so they count only when nothing was found.
const UNSURE = setOf(
  'yes no i m s im don dont t online ask asking something question questions understand explain write private info information topic topics subject subjects list new made group chat everything summary overview real person human ' +
    'intreb intrebi ceva intrebare intrebari inteleg explici explica scriu scrie privat informatie informatii subiect subiecte materii lista facut pornit oprit grup grupul totul fa rezumat om omul persoana reala',
);

// "Ce mai e nou?", "did anything change?". Whoever missed something at a time asks about that time.
const NEWS = setOf('nou noua noi noutate noutati noutatile schimbat schimbari schimbarile modificat modificari modificarile mutat amanat adaugat ultimele recente recent new news changed change changes moved postponed updated update updates added latest recently happened intamplat');
const MISSED = setOf('miss missed pierdut ratat');
/** "I was away for a week, what did I miss?" */
const AWAY = setOf('away absent sick ill busy offline while lipsit lipsita plecat plecata bolnav bolnava ocupat ocupata intrat citit trecut trecuta');
/** "I am new here", "sunt nou în grup", "who added you?": they ask what this is. */
const NEWCOMER = /\b(?:i(?: a|['\u2019])m|we(?: a|['\u2019])re|sunt|suntem) (?:\w+ )?(?:new|nou[aei]?|noi)\b|\b(?:te-?au? \w+at|added you)\b/;
const TIME = setOf(`${TIMES.en} ${TIMES.ro}`);

const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Whether a word asks how certain something is. */
export const isSure = (word) => SURE.has(word);

/** Whether a word is one of those people use about what is saved, or about asking: "ce detalii ai?", "what changes are there?". */
export const isAboutAsking = (word) => [NEWS, UNSURE, SMALL_TALK, ASKING].some((set) => set.has(word)) || /^(?:detail|detali|lucr|vest|stir)/.test(word);

/** Whether nothing in a message says what it is about: "mersi", "hello", "ce poți să faci?". */
export const isSmallTalk = (text) => wordsOf(text).every((w) => isQuestionWord(w) || isEverydayWord(w) || SMALL_TALK.has(w) || isSure(w));

/** "What is new tomorrow?" and "ce e nou luni?" are about that day. */
const TO_COME = new RegExp(`\\b(?:maine|poimaine|diseara|tomorrow|tonight|next (?!to\\b)|viito(?:r|are)|urmato(?:r|are))\\b|\\b(?:nou|new) (?:on |pe )?(?:${[...WORDS.en.days, ...WORDS.ro.days].map(fold).join('|')})\\b`);

/** Whether a message asks what is new, or what changed, and names nothing: "ce mai e nou?", "did anything change this week?". */
export function isAboutNews(text) {
  if (TO_COME.test(fold(text))) return false;
  const words = wordsOf(text);
  const has = (set) => words.some((w) => set.has(w));
  const isSince = /\b(?:since|de pe|din|de la)\b/.test(fold(text)); // "since 15 December"
  return !NEWCOMER.test(fold(text)) && (has(NEWS) || (has(MISSED) && (has(AWAY) || !has(TIME)))) && words.every((w) => isQuestionWord(w) || isEverydayWord(w) || [NEWS, MISSED, AWAY, TIME, SMALL_TALK, UNSURE].some((set) => set.has(w)) || (isSince && /^\d{1,2}$/.test(w)));
}

/**
 * What a message is that found nothing.
 *
 * @param {string} text
 * @returns {'thanks'|'bye'|'dangling'|'bot'|undefined}  `dangling`: a question without what it is about, such as "și unde?".
 *   `bot`: a greeting, a question about the bot itself, or one of somebody who does not know how to ask. undefined: it
 *   has a word that is none of these.
 */
export function smallTalkIn(text) {
  const words = wordsOf(text);
  const has = (set) => words.some((w) => set.has(w));
  // "And the other 4?", after an answer that shows 10 of 14.
  if (!words.every((w) => isQuestionWord(w) || isEverydayWord(w) || [SMALL_TALK, ASKING, SURE, OFF, UNSURE, NEWS].some((set) => set.has(w)) || (/^\d{1,2}$/.test(w) && has(ASKING)))) return undefined;
  if ((has(SURE) || has(OFF)) && !has(BOT)) return 'dangling'; // "are you sure?", "is it cancelled?"
  if (has(ASKING)) return has(BOT) || has(CALLED) ? 'bot' : 'dangling';
  if (has(BOT) || text.includes('?')) return 'bot';
  if (has(BYE)) return 'bye';
  return has(THANKS) && !has(GREETINGS) ? 'thanks' : 'bot';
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
