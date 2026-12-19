import { addDays, isDate, weekdayOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS } from './label.js';
import { MONTHS, nearDate, WEEKDAYS } from './when.js';
import { isQuestionWord, languageOf } from './words.js';

/**
 * What a question asks for, read from its words: a time, groups, the names of subjects, the kinds of thing,
 * and the words that are none of these. Every word is used once, so the 25 of "exam 25 January" is a day and
 * not the number of an exam.
 */

const ENDINGS = new Set(
  ('a e i u o s es ul ului le lui lor ii ei iei ea ia ele elor ile ilor iile iilor uri urile urilor iu iul iului iuri iurile iurilor ' +
    'ua uei uele').split(' '),
);

/** Romanian plurals change the last vowel: raport, rapoarte. */
const evenVowels = (w) => w.replaceAll('oa', 'o');

/** The part of a word its endings do not change: "factura" and "facturile" share "factur". */
const stem = (w) => (w.length > 3 ? w.replace(/[ieau]+$/, '') : w);

/** Whether `word` is `name` or an inflected form of it. */
export function sameWord(word, name) {
  if (word === name) return true;
  if (/\d/.test(name)) return false;
  const [w, s] = [evenVowels(word), evenVowels(stem(name))];
  return s.length >= 3 && w.startsWith(s) && (w === s || ENDINGS.has(w.slice(s.length)));
}

const meanings = new Map(); // by name; every word of a question is compared with every name

/** The words that mean the same as `name`, itself included: the kinds of thing have a name in each language. */
function meaningsOf(name) {
  if (!meanings.has(name)) meanings.set(name, [name, ...(KINDS.find((names) => names.some((n) => sameWord(name, n))) ?? [])]);
  return meanings.get(name);
}

/** Whether `word` from a question means `name`, also in the other language. */
export const means = (word, name) => meaningsOf(name).some((n) => sameWord(word, n));

/** The words of a folded text, with where they stand in it. `101/2` is one word, `atlas/meeting` two. */
const tokensOf = (text) => [...text.matchAll(/\d+\/\d+|[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));

const names = (map) => [...map.keys()].sort((a, b) => b.length - a.length).join('|');
const MONTH = names(MONTHS);
const LONG_MONTH = [...MONTHS.keys()].filter((n) => n.length > 3).join('|');
const DAY = [...WEEKDAYS.keys()].filter((n) => n.length > 3 || n === 'joi').join('|');
const ARTICLED = { lunea: 1, martea: 2, miercurea: 3, joia: 4, vinerea: 5 };

/** The first and last day of the month that `date` is in. */
function monthOf(date) {
  const from = `${date.slice(0, 7)}-01`;
  return { from, to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1) };
}

/**
 * The time a question names. Forms that say more come first. `week` is a numbered week, whose days only the
 * calendar knows.
 *
 * @param {(re: RegExp) => RegExpExecArray | null} take  Finds a form and uses up its words.
 * @param {string} today
 * @returns {{ from?: string, to?: string, week?: number } | undefined}
 */
function readTime(take, today) {
  const on = (date) => ({ from: date, to: date });
  const monday = addDays(today, 1 - weekdayOf(today));
  const month = (name) => MONTHS.get(name);
  const weekday = () => take(new RegExp(`\\b(?:${DAY}|${Object.keys(ARTICLED).join('|')})\\b`, 'g'));
  let m;

  if ((m = take(/\b(?:saptamana|sapt|week) (?:a )?(\d{1,2})(?:-a)?\b(?!\.\d)/))) return { week: Number(m[1]) };

  // A date, with the weekday next to it if there is one. One that does not exist, such as 14.30, is no date.
  const dated = (re, read) => {
    const found = re.exec(take.text);
    const range = found && read(found);
    if (!range) return undefined;
    take(re);
    weekday();
    return range;
  };
  const day = (d, mo, y) => {
    const date = nearDate(d, mo, y, today);
    return date && isDate(date) ? on(date) : undefined;
  };
  const date =
    dated(/\b(\d{4})-(\d{2})-(\d{2})\b/, ([, y, mo, d]) => day(d, mo, y)) ??
    dated(new RegExp(`\\b(\\d{1,2}) ?- ?(\\d{1,2}) (${MONTH})\\b`), ([, a, z, mo]) => {
      const [from, to] = [day(a, month(mo)), day(z, month(mo))];
      return from && to && from.from <= to.to ? { from: from.from, to: to.to } : undefined;
    }) ??
    dated(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})\\b(?: (\\d{4})\\b)?`), ([, d, mo, y]) => day(d, month(mo), y)) ??
    dated(new RegExp(`\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)`), ([, mo, d]) => day(d, month(mo))) ??
    dated(/(?<!\b(?:la|ora|at) |[\d.:])\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?\b(?![.:]\d)/, ([, d, mo, y]) => day(d, mo, y));
  if (date) return date;

  if ((m = take(/\b(?:in|peste) (\d{1,2}) (?:de )?(?:zile|days)\b/))) return on(addDays(today, Number(m[1])));
  if (take(/\b(?:(?:saptamana|sapt) (?:viitoare|urmatoare|care vine)|next week)\b/)) return { from: addDays(monday, 7), to: addDays(monday, 13) };
  if (take(/\b(?:(?:saptamana|sapt) (?:asta|aceasta|curenta)|this week)\b/)) return { from: today, to: addDays(monday, 6) };
  if (take(/\b(?:luna (?:viitoare|urmatoare)|next month)\b/)) return monthOf(addDays(monthOf(today).to, 1));
  if (take(/\b(?:luna (?:asta|aceasta|curenta)|this month)\b/)) return { from: today, to: monthOf(today).to };
  // "mai" is also "more" and "may" a verb, so a month on its own needs a word in front of it.
  if ((m = take(new RegExp(`\\b(?:in|din|pe|luna|during) (?:luna )?(${LONG_MONTH}|mai|may)\\b`)))) {
    const first = nearDate('1', month(m[1]), undefined, today);
    return monthOf(first);
  }
  if (take(/\bweekend(?:ul)?\b/)) {
    const saturday = addDays(monday, 5);
    return { from: [today, saturday].sort()[1], to: addDays(monday, 6) };
  }
  if (take(/\b(?:poimaine|day after tomorrow)\b/)) return on(addDays(today, 2));
  if (take(/\b(?:maine|tomorrow)\b/)) return on(addDays(today, 1));
  if (take(/\b(?:azi|astazi|today|diseara|tonight)\b/)) return on(today);
  if (take(/\b(?:ieri|yesterday)\b/)) return on(addDays(today, -1));
  if ((m = weekday())) return on(addDays(today, ((ARTICLED[m[0]] ?? WEEKDAYS.get(m[0])) - weekdayOf(today) + 7) % 7));
  return undefined;
}

/**
 * @param {string} question
 * @param {{ today: string, names: { form: string, key: string, exact: boolean }[], kinds: string[], groups: Set<string> }} known
 *   `names`: what subjects are called; an `exact` one counts only in capitals. `kinds`: the things entries are
 *   about, such as `report`. `groups`: the group numbers in use.
 * @returns {{
 *   time?: { from?: string, to?: string, week?: number },
 *   deadlines: boolean,
 *   groups: string[],
 *   about: string[],
 *   kinds: { name: string, typed: string, number?: string }[],
 *   others: { word: string, typed: string, named: boolean }[],
 * }} `others`: the words that mean something and are none of the rest. `named`: it stands where the name of a
 *   subject would, as "chemistry" in "the chemistry exam". In Romanian the name comes after: "examenul chimie".
 */
export function readQuestion(question, { today, names: subjects, kinds, groups: inUse }) {
  const text = fold(question);
  const tokens = tokensOf(text);
  const typed = tokensOf(question.normalize('NFC')).map((t) => t.word);
  if (typed.length !== tokens.length) typed.splice(0, typed.length, ...tokens.map((t) => t.word));
  const used = new Set();
  const free = (at, size = 1) => Array.from({ length: size }, (_, n) => at + n).every((n) => n < tokens.length && !used.has(n));
  const use = (at, size = 1) => {
    for (let n = at; n < at + size; n++) used.add(n);
  };

  const take = (re) => {
    const once = re.flags.includes('g') ? [...take.text.matchAll(re)] : [re.exec(take.text)].filter(Boolean);
    for (const m of once) for (const [n, t] of tokens.entries()) if (t.start < m.index + m[0].length && t.end > m.index) used.add(n);
    for (const m of once) take.text = take.text.slice(0, m.index) + '|'.repeat(m[0].length) + take.text.slice(m.index + m[0].length);
    return once[0] ?? null;
  };
  take.text = text;
  const time = readTime(take, today);
  const deadlines = !!take(/\b(?:deadline\w*|due|termen\w*(?: limita)?|data limita|pana cand)\b/);

  const isPlace = (n) => /^(?:sala|salii|room|lab\w*|cabinet\w*|etaj\w*|floor|nr|numarul|number)$/.test(tokens[n - 1]?.word ?? '');

  // A number is a group when the question says so, or when an entry uses it and no word makes it something else.
  const groups = [];
  for (const [n, { word }] of tokens.entries()) {
    if (used.has(n) || !/^\d+(?:\/\d+)?$/.test(word)) continue;
    const before = tokens[n - 1]?.word ?? '';
    const said = /^(?:grup\w*|gr|groups?)$/.test(before) || (groups.length > 0 && /^(?:si|and|sau|or)$/.test(before));
    const isUsed = [...inUse].some((g) => g === word || g.startsWith(`${word}/`) || word.startsWith(`${g}/`));
    if (said || (word.length > 2 && isUsed && !isPlace(n))) {
      groups.push(word);
      use(n);
    }
  }

  // Subjects: the longest name wins over a part of it, and names beside it still count.
  const hits = subjects
    .flatMap(({ form, key, exact }) => {
      const parts = exact ? [form] : fold(form).split(/[\s-]+/);
      const at = tokens.findIndex((_, n) => free(n, parts.length) && parts.every((p, k) => (exact ? typed[n + k] === p.toUpperCase() : means(tokens[n + k].word, p))));
      return at < 0 ? [] : [{ key, at, size: parts.length }];
    })
    .sort((a, b) => b.size - a.size);
  const about = new Set();
  const names = [];
  for (const hit of hits) {
    if (names.some((h) => h.size > hit.size && h.at <= hit.at && hit.at + hit.size <= h.at + h.size)) continue;
    names.push(hit);
    about.add(hit.key);
  }
  for (const { at, size } of names) use(at, size);

  const asked = [];
  for (const name of kinds) {
    const size = name.split('-').length;
    const at = tokens.findIndex((_, n) => free(n, size) && name.split('-').every((p, k) => means(tokens[n + k].word, p)));
    if (at < 0) continue;
    const next = free(at + size) && /^\d{1,2}$/.test(tokens[at + size].word) ? tokens[at + size].word : undefined;
    asked.push({ name, at, size: size + (next ? 1 : 0), typed: typed.slice(at, at + size).join(' '), number: next });
  }
  for (const { at, size } of asked) use(at, size);

  const isKind = (n) => asked.some((k) => k.at === n);
  const nameIsAfter = languageOf(question) === 'ro';
  const others = [...tokens.entries()]
    .filter(([n, { word }]) => !used.has(n) && !isQuestionWord(word) && !isEverydayWord(word) && word.length > 1 && (!/^\d+$/.test(word) || isPlace(n)))
    .map(([n, { word }]) => ({
      word,
      typed: typed[n],
      named: /^(?:la|de|din|pentru|despre|for|of|about)$/.test(tokens[n - 1]?.word ?? '') || isKind(n + 1) || (nameIsAfter && isKind(n - 1)),
    }));
  return { time, deadlines, groups, about: [...about], kinds: asked.map(({ name, typed: t, number }) => ({ name, typed: t, number })), others };
}
