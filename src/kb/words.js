import { fold } from './fold.js';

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
    where: 'Where',
    for: 'For',
    points: 'Points',
    cancelled: 'CANCELLED',
    past: 'past',
    tentative: 'not confirmed, ',
    announced: 'announced on',
    nothing: 'Nothing was announced',
    about: 'about',
    during: 'for',
    or: 'or',
    known: 'What I know about',
    some: (shown, all) => `These are ${shown} of ${all}. Ask for something more precise.`,
    unknown: 'I found nothing about that in the announcements.',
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
    where: 'Unde',
    for: 'Pentru',
    points: 'Punctaj',
    cancelled: 'ANULAT',
    past: 'a trecut',
    tentative: 'neconfirmat, ',
    announced: 'anunțat pe',
    nothing: 'Nu am nimic anunțat',
    about: 'despre',
    during: 'pentru',
    or: 'sau',
    known: 'Ce știu despre',
    some: (shown, all) => `Acestea sunt ${shown} din ${all}. Întreabă mai precis.`,
    unknown: 'Nu am găsit nimic despre asta în anunțuri.',
  },
};

// What a question is made of besides its subject.
const ASKED_IN = {
  en: 'is are was were the an and or of to for on in at with about when where what who how which please thanks hello hi there this next my our today tomorrow week monday tuesday wednesday thursday friday saturday sunday',
  ro: 'e este sunt era fi avem aveti aveam aveau vrea vreau stie stii stiti poate pot care cand unde cum cine cat cate cati cata ce la de din pe cu sa se si despre pentru mai bun buna dar daca acum iar tot toate tu el ea noi voi asta acesta aceasta ala cumva te rog mersi salut azi astazi maine poimaine saptamana luni marti miercuri joi vineri sambata duminica',
};
const SETS = { en: new Set(ASKED_IN.en.split(' ')), ro: new Set(ASKED_IN.ro.split(' ')) };

/** Whether a folded word says nothing about the subject of a question, in either language. */
export const isQuestionWord = (word) => SETS.en.has(word) || SETS.ro.has(word);

/**
 * The language a question is asked in, by its small words. One without any ("atlas") counts as Romanian.
 *
 * @param {string} text
 * @returns {Lang}
 */
export function languageOf(text) {
  const words = fold(text).split(/[^\p{L}]+/u);
  const count = (lang) => words.filter((w) => SETS[lang].has(w)).length;
  return count('en') > count('ro') ? 'en' : 'ro';
}
