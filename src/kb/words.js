import { code } from '../core/format.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, OTHER_WORDS } from './label.js';

/**
 * The words answers are made of, in the two languages people ask in. The commands and the syntax of the
 * admins are in English only.
 *
 * @typedef {'en'|'ro'} Lang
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
    saved: 'saved on',
    nothing: 'Nothing is saved',
    about: 'about',
    during: 'for',
    or: 'or',
    known: 'What I know about',
    deadlines: 'deadlines',
    isWeek: (week) => `It is ${week}.`,
    noWeek: (next) => `There is no numbered week now.${next ? ` Next is ${next}.` : ''}`,
    person: 'Nothing is saved about who that is.',
    price: 'Nothing is saved about the price.',
    some: (shown, all) => `These are ${shown} of ${all}. Ask for something more precise.`,
    unknown: `I found nothing about that. Ask with the name of the subject, or send ${code('jarvis help')}.`,
    empty: 'Nothing is saved yet.',
    ask: `Write your question after my name, such as ${code('jarvis when is the atlas meeting?')}`,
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
    saved: 'salvat pe',
    nothing: 'Nu am nimic salvat',
    about: 'despre',
    during: 'pentru',
    or: 'sau',
    known: 'Ce știu despre',
    deadlines: 'termene',
    isWeek: (week) => `Este ${week}.`,
    noWeek: (next) => `Acum nu este o săptămână numerotată.${next ? ` Urmează ${next}.` : ''}`,
    person: 'Nu am niciun nume salvat.',
    price: 'Nu am nimic salvat despre preț.',
    some: (shown, all) => `Acestea sunt ${shown} din ${all}. Întreabă mai precis.`,
    unknown: `Nu am găsit nimic despre asta. Întreabă cu numele subiectului sau scrie ${code('jarvis help')}.`,
    empty: 'Încă nu am nimic salvat.',
    ask: `Scrie întrebarea după numele meu, de exemplu ${code('jarvis când e ședința atlas?')}`,
  },
};

// What a question is made of besides its subject: small words, and the verbs people ask with.
const ASKED_IN = {
  en:
    'is are was were be been the an and or not of to for on in at from by with about when where what who how which why please thanks sorry excuse hello hi hey there this that these next last my our your ' +
    'do does did can could would should will have has had get give find tell show know need want feel send start starts begin begins end ends happen happens happening going take takes place any anything some every each more much many also still yet open ' +
    'if then than here before after during again just only very too out up off he she they them his her its their us me whom whose may might must let got been being new time date planned scheduled you now',
  ro:
    'e este sunt suntem era erau fi avem aveti aveam aveau are au vrea vreau vrem stie stii stiti stim poate pot putem puteti care cand unde cum cine cat cate cati cata ce la de din pe in cu sa se si sau nu despre pentru prin pana mai bun buna dar daca acum iar tot toate toti ' +
    'tu el ea noi voi eu imi iti mi ti ne va ma te asta acesta aceasta ala aia cumva oare rog scuze scuza scuzati mersi multumesc salut buna inca deja doar numai loc ora ' +
    'incepe incep termina tine tin afla gasesc gaseste gasim trimit trimite trimitem trebuie merge merg face fac facem faceti spune spui spuneti zi zici dai dati dau arata exista fiecare urmeaza programat programata programate stabilit stabilita stabilite urmatorul urmatoarea ultimul ultima ' +
    'am ai ati as fi fie fost voi vor cui catre dupa inainte intre fara aici acolo departe atunci asa cel cei cele ale unui unei niste vreun vreo nou noua noul noile data',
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
const LANGUAGE = Object.fromEntries(['en', 'ro'].map((lang) => [lang, new Set([...SETS[lang], ...TIMES[lang].split(' '), ...NAMES[lang]])]));

/** The words that say nothing about the subject of a question, in both languages. */
export const SMALL_WORDS = [...SETS.en, ...SETS.ro];

/** Whether a folded word is one of them. */
export const isQuestionWord = (word) => SETS.en.has(word) || SETS.ro.has(word);

export const SMALL_TALK = new Set('ok okay bine foarte mult super bravo ms mersi multam gata esti faci poti stii thx thank pls you good nice great well haha lol seara dimineata ziua noapte pa papa robot bot'.split(' '));

/** Whether nothing in a message says what it is about: "mersi", "hello", "ce poți să faci?". */
export const isSmallTalk = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((w) => isQuestionWord(w) || isEverydayWord(w) || SMALL_TALK.has(w));

/**
 * The language a question is asked in, by its small words and the names of things. One without any ("atlas")
 * counts as Romanian.
 *
 * @param {string} text
 * @returns {Lang}
 */
export function languageOf(text) {
  const words = fold(text).split(/[^\p{L}]+/u);
  const count = (lang) => words.filter((w) => LANGUAGE[lang].has(w)).length;
  return count('en') > count('ro') ? 'en' : 'ro';
}
