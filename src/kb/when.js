/**
 * The time grammar of the admin language: one written time ("vin 20.11 14:00-16:00 (101, 103)",
 * "week 13-14", "every fri 16:00", "tbd") to one Slot, and back to its canonical text.
 *
 * Nothing is guessed: what the grammar does not cover is an error the admin sees, because a wrong
 * time in the knowledge base is repeated to everyone who asks.
 */

import { addDays, isDate, weekdayOf } from './calendar.js';
import { fold } from './fold.js';

// Folded names, Romanian and English; the place in the list is the number. The first three letters
// are the usual short form in both languages. Weekdays and months are looked up apart, so "mar" is
// marti (Tuesday) before a date and martie (March) after a day number.
const numbered = (lists) =>
  new Map(lists.flatMap((names, i) => names.split(' ').flatMap((n) => [[n, i + 1], [n.slice(0, 3), i + 1]])));

export const WEEKDAYS = numbered([
  'luni monday',
  'marti tuesday tues',
  'miercuri mierc wednesday weds',
  'joi thursday thur thurs',
  'vineri friday',
  'sambata saturday',
  'duminica sunday',
]);

export const MONTHS = numbered([
  'ianuarie january',
  'februarie february',
  'martie march',
  'aprilie april',
  'mai may',
  'iunie june',
  'iulie july',
  'august',
  'septembrie september sept',
  'octombrie october',
  'noiembrie november',
  'decembrie december',
]);

const WEEKDAY_OUT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const DAY_FORMS = [
  /^(?<day>\d{1,2})\.(?<month>\d{1,2})(?:\.(?<year>\d{4}|\d{2}))?(?: (?<rest>.+))?$/,
  /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})(?: (?<rest>.+))?$/,
  /^(?<day>\d{1,2}) (?<month>[a-z]+)\.?(?: (?<year>\d{4}))?(?: (?<rest>.+))?$/,
];

// Several days, '03.02 - 05.02' or '28 dec - 3 jan', with the hours of each day after them. '3-5 feb' says the month once.
const DAY = String.raw`(?:[a-z]+\.? )?(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}(?:\.(?:\d{4}|\d{2}))?|\d{1,2} [a-z]+\.?(?: \d{4})?)`;
const DAYS = new RegExp(`^(${DAY}) ?- ?(${DAY}(?: .+)?)$`);
const MONTH_ONCE = /^(\d{1,2})(?= ?- ?\d{1,2} ([a-z]+))/;

const DASHES = /[\u2010-\u2015\u2212]/g;

const fail = (code, details) => ({ ok: false, code, ...details });

/** Fold a time for matching. Phones write long dashes, and a comma only separates ("vineri, 13.11"). */
const clean = (text) => fold(String(text ?? '').replace(DASHES, '-').replace(/,/g, ' '));

/** The date, or '' when it does not exist (near today, if no year was written). */
export function nearDate(day, month, year, today) {
  const inYear = (y) => `${y}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  if (year) {
    const date = inYear(year.length === 2 ? `20${year}` : year);
    return isDate(date) ? date : '';
  }
  const from = addDays(today, -90);
  const to = addDays(today, 275);
  const years = [from.slice(0, 4), to.slice(0, 4)];
  return years.map(inYear).find((d) => isDate(d) && from <= d && d <= to) ?? '';
}

/**
 * Read the day a cleaned text starts with; `rest` is what follows it. Without a year it is near `today`, or, when
 * `last` is given, before that day.
 */
function readDay(text, today, last) {
  const named = /^([a-z]+)\.? (.+)$/.exec(text);
  const weekday = named && WEEKDAYS.get(named[1]);
  if (named && !weekday) return fail('bad-when');
  const dayText = named ? named[2] : text;
  const parts = DAY_FORMS.map((form) => form.exec(dayText)).find(Boolean)?.groups;
  const month = parts && (/\d/.test(parts.month) ? parts.month : MONTHS.get(parts.month));
  if (!month) return fail('bad-when');
  const before = last && String(Number(last.slice(0, 4)) - (Number(month) > Number(last.slice(5, 7)) ? 1 : 0));
  const date = nearDate(parts.day, month, parts.year ?? before, today);
  if (!date) return fail('bad-date');
  const expected = weekdayOf(date);
  if (weekday && weekday !== expected) return fail('weekday-mismatch', { expected, date });
  return { ok: true, date, rest: parts.rest ?? '', hasYear: !!parts.year };
}

/**
 * Read '14:00', '14:00-16:00', '14.00', '14-16', 'la 14' or 'de la 14 la 16'. An hour alone needs its minutes or a word
 * before it: "19.11 14" may be a typo.
 */
function readHours(text) {
  if (!text) return { ok: true, hours: {} };
  const isNamed = /^(?:ora|orele|la|at|from|de la) /.test(text);
  const hours = text
    .replace(/\bor(?:a|ele) /g, '')
    // "10 to 12" is also ten to twelve, so without its minutes it is a range only after "from".
    .replace(/^((?:from|de la) \S+|\d{1,2}[:.]\d{2}) (?:to|la|pana la) (?=\d)/, '$1-')
    .replace(/^(?:de la|la|at|from) /, '');
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?: ?- ?(\d{1,2})(?:[:.](\d{2}))?)?$/.exec(hours);
  if (!m || (!isNamed && !m[2] && !m[3])) return fail('bad-time');
  const clock = (h, min = '00') => (h < 24 && min < 60 ? `${h.padStart(2, '0')}:${min}` : '');
  const start = clock(m[1], m[2]);
  if (!m[3]) return start ? { ok: true, hours: { start } } : fail('bad-time');
  const end = clock(m[3], m[4]);
  if (!start || !end) return fail('bad-time');
  return start < end ? { ok: true, hours: { start, end } } : fail('reversed-range');
}

/**
 * Read an audience: '101, 102/1', '101 and 102', or 'grupele 101, 102' as answers show it.
 *
 * @param {string} text
 * @returns {{ ok: true, groups: string[] } | { ok: false, code: 'bad-group', value: string }}
 */
export function parseGroups(text) {
  const items = text.normalize('NFC').split(/,?\s+(?:and|[sșş]i)\s+|,/iu);
  const groups = items.map((g) => g.trim().replace(/^(?:groups?|grup(?:a|e|ele))\s+/i, ''));
  const bad = groups.find((g) => !/^\d+(?:\/\d+)?$/.test(g));
  return bad === undefined ? { ok: true, groups } : fail('bad-group', { value: bad });
}

/**
 * Read a day on its own. A day without a year gets the year that puts it between 90 days before
 * `today` and 275 days after it. Those two ends can be the same day of two years; the past one wins.
 *
 * @param {string} text
 * @param {{ today: string }} opts
 * @returns {{ ok: true, date: string }
 *   | { ok: false, code: 'bad-date' }
 *   | { ok: false, code: 'weekday-mismatch', expected: number, date: string }}
 */
export function parseDate(text, { today }) {
  const day = readDay(clean(text), today);
  if (day.code === 'weekday-mismatch') return day;
  return day.ok && !day.rest ? { ok: true, date: day.date } : fail('bad-date');
}

/** @param {string} date */
export function formatDate(date) {
  const [year, month, day] = date.split('-');
  return `${WEEKDAY_OUT[weekdayOf(date) - 1]} ${day}.${month}.${year}`;
}

/**
 * Read one time. Error codes:
 * - bad-when: not a form the grammar knows
 * - bad-date: a day that does not exist
 * - weekday-mismatch: the date is on another weekday; `expected` is that weekday (1 = Monday) and
 *   `date` the day as it was understood, with its year
 * - bad-time: what follows the day is not a time of day
 * - reversed-range: the end is not after the start, or the last week is before the first
 * - bad-week: week 0
 * - bad-group: `value` is the part of the audience that is not a group
 *
 * @param {string} text
 * @param {{ today: string }} opts
 * @returns {{ ok: true, slot: import('./types.js').Slot }
 *   | { ok: false, code: string, expected?: number, date?: string, value?: string }}
 */
export function parseSlot(text, { today }) {
  const written = String(text ?? '').trim();
  if (TWO_DATES.test(written)) return fail('bad-time'); // or the second one would be read as an hour
  const audience = /\(([^()]*)\)$/.exec(written);
  const time = readTime(clean(audience ? written.slice(0, audience.index) : written), today);
  if (!time.ok || !audience) return time;
  const read = parseGroups(audience[1]);
  return read.ok ? { ok: true, slot: { ...time.slot, groups: read.groups } } : read;
}

/** "12.01, 14.01": two days of one month, and not 14:01 on the first. */
const TWO_DATES = /^\d{1,2}\.(\d{1,2})(?:\.\d{2,4})?\s*(?:[,;&+]|(?:and|[sșş]i)\s)\s*\d{1,2}\.\1(?![\d:])/iu;

/** Read a cleaned time without its audience. */
function readTime(text, today) {
  if (text === 'tbd') return { ok: true, slot: { type: 'tbd' } };

  const week = /^(?:week|saptamana|sapt\.?) (\d{1,2})(?: ?- ?(\d{1,2}))?$/.exec(text);
  if (week) {
    const weekFrom = Number(week[1]);
    const weekTo = Number(week[2] ?? week[1]);
    if (!weekFrom) return fail('bad-week');
    return weekFrom <= weekTo ? { ok: true, slot: { type: 'week', weekFrom, weekTo } } : fail('reversed-range');
  }

  const weekly = /^(?:every|in fiecare) ([a-z]+)\.?(?: (.+))?$/.exec(text);
  if (weekly) {
    const weekday = WEEKDAYS.get(weekly[1]);
    if (!weekday) return fail('bad-when');
    const read = readHours(weekly[2]);
    return read.ok ? { ok: true, slot: { type: 'weekly', weekday, ...read.hours } } : read;
  }

  const days = DAYS.exec(text.replace(MONTH_ONCE, '$1 $2'));
  const end = days && readDay(days[2], today);
  const day = readDay(days?.[1] ?? text, today, end?.hasYear ? end.date : undefined); // "3-5 feb 2028" says the year once
  if (!day.ok) return day;
  const last = days ? readDay(days[2], day.date) : day;
  if (!last.ok) return last;
  if (days && last.date <= day.date) return fail('reversed-range');
  const read = readHours(last.rest);
  return read.ok ? { ok: true, slot: { type: 'at', date: day.date, ...(days && { dateTo: last.date }), ...read.hours } } : read;
}

// What people can get wrong in a time, with the way it is written.
const HOUR_OF_12 = /\b(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\b\.?/gi; // "8am", "2:30 pm"
/** "2-4pm", "de la 2 la 4 pm". It does not begin inside a date, and "20.01 la 2pm" and "joi 7 la 2pm" are a day with one hour. */
const RANGE_OF_12 = /(?<![\d.:-])(?!\d{1,2}\.(?:0[1-9]|1[0-2])\b)\b(1[0-2]|0?[1-9])(?:[:.](\d{2}))?(?: ?- ?| to |(?<=\bde la \d{1,2}(?:[:.]\d{2})?) la | p[aâ]n[aă] la )(1[0-2]|0?[1-9])(?:[:.](\d{2}))? ?([ap])\.?m\b\.?/gi;

/** The hours of "2-4pm". The start is in the same half of the day as the end, or in the other one when it would not come before it. */
function hoursOf12(_, h, min = '00', endH, endMin = '00', half) {
  const clock = (hour, minutes, isPm) => `${String((Number(hour) % 12) + (isPm ? 12 : 0)).padStart(2, '0')}:${minutes}`;
  const isPm = half.toLowerCase() === 'p';
  const isBefore = clock(h, min) < clock(endH, endMin);
  return `${clock(h, min, isBefore ? isPm : !isPm)}-${clock(endH, endMin, isPm)}`;
}

const CORRECTIONS = [
  [RANGE_OF_12, hoursOf12],
  [HOUR_OF_12, (_, h, min = '00', half) => `${(Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0)}:${min}`],
  [/^(lun|mar[tț]|miercur|viner)ea\b/i, (_, day) => `în fiecare ${day}i`], // "lunea" is every Monday
  [/^joia\b/i, 'în fiecare joi'],
  [/^((?:mon|tues|wednes|thurs|fri|satur|sun)day)s\b/i, 'every $1'],
  [/^(?:[iî]ntre|between|de pe|from) (\d{1,2}) (?:[sșş]i|and|p[aâ]n[aă] (?:pe|la)|to) (?=\d)/i, '$1-'],
  [/^(\d{1,2}[:.]\d{2}(?: ?- ?\d{1,2}[:.]\d{2})?),? (.+?)( ?\(.+)?$/, '$2 $1$3'], // the hours before the day
  [/ (\d{1,2})(?= ?\(|$)/, ' $1:00'], // an hour without its minutes
  [/^(?:on|by|until|pe|p[aâ]n[aă] (?:la|pe)) /i, ''], // a word before the day
  [/ (?:for|pentru) ([^()]+)$/i, ' ($1)'], // the groups without parentheses, before the time, or without commas
  [/(:\d{2}) ([^()]+)$/, '$1 ($2)'],
  [/^(\d[\d/, ]*): (.+)$/, '$2 ($1)'],
  [/(\d) (?=[\d/ ]+\)$)/g, '$1, '],
];
const SOON = new Map([['azi', 0], ['astazi', 0], ['today', 0], ['maine', 1], ['tomorrow', 1], ['poimaine', 2]]);

/**
 * A time that cannot be read, the way its author may have meant it. It is only for them to see, because nothing that is
 * guessed may be saved.
 *
 * @param {string} text
 * @param {{ today: string }} opts
 * @returns {string | undefined}
 */
export function likelySlot(text, { today }) {
  const written = text
    .trim()
    .replace(DASHES, '-')
    .replace(/\s+/g, ' ')
    .replace(/^(\D*\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![^\s,])/, (_, ...date) => date.slice(0, 3).filter(Boolean).join('.'));
  let dated = written;
  // "Monday" alone gets the date of the next one, and "tomorrow" becomes a date.
  const [, word, rest = ''] = /^(\p{L}+)\.?,?(?: (.+))?$/u.exec(written) ?? [];
  const weekday = WEEKDAYS.get(fold(word));
  const days = weekday ? ((weekday - weekdayOf(today) + 6) % 7) + 1 : SOON.get(fold(word));
  if (days !== undefined && !readDay(clean(rest), today).ok) {
    const [, month, day] = addDays(today, days).split('-');
    dated = `${weekday ? `${word} ` : ''}${day}.${month} ${rest}`.trim();
  }
  const all = CORRECTIONS.reduce((t, [from, to]) => t.replace(from, to), dated);
  return [written, dated, ...CORRECTIONS.map(([from, to]) => dated.replace(from, to)), all].find((t) => parseSlot(t, { today }).ok);
}

/**
 * Two or more days written on one line, each the way it goes on a line of its own: "22.01, 25.01 10:00", "every tue and
 * thu 14:00". undefined when it is something else.
 *
 * @param {string} text
 * @param {{ today: string }} opts
 * @returns {string[] | undefined}
 */
export function severalDays(text, { today }) {
  const audience = /\s*\([^()]*\)$/.exec(text.trim())?.[0] ?? '';
  const parts = text.trim().slice(0, text.trim().length - audience.length).split(/\s*(?:[,;&+]|\s(?:and|[sșş]i)\s)\s*/iu).filter(Boolean);
  if (parts.length < 2 || parts.length > 7) return undefined;
  const last = parts.at(-1);
  const hours = / (?:\d{1,2}(?:[:.]\d{2})? ?- ?\d{1,2}(?:[:.]\d{2})?|\d{1,2}[:.]\d{2})$/.exec(last)?.[0] ?? '';
  const month = /\d (\p{L}+)$/u.exec(last.slice(0, last.length - hours.length))?.[1];
  const names = parts.map((part) => /^(?:(?:every|[iî]n fiecare) )?(\p{L}+)(?= |$)/iu.exec(part)?.[1]).map((name) => name && WEEKDAYS.has(fold(name)) && name);
  if (names.some(Boolean) && (!names.every(Boolean) || parts.slice(0, -1).some((part) => /\d/.test(part)))) return undefined; // "friday, 22.01" is one day
  const days = parts.map((part, n) => {
    if (names[n]) return `${/^(?:mon|tue|wed|thu|fri|sat|sun)/i.test(names[n]) ? 'every' : 'în fiecare'} ${names[n]}${hours}`;
    return n === parts.length - 1 ? part : `${part}${/^\d{1,2}$/.test(part) && month ? ` ${month}` : ''}${hours}`;
  });
  return days.every((day) => parseSlot(day, { today }).ok) ? days.map((day) => `${day}${audience}`) : undefined;
}

/**
 * The canonical text of a slot, which `parseSlot` reads back to the same slot whatever the day.
 *
 * @param {import('./types.js').Slot} slot
 * @returns {string}
 */
export function formatSlot(slot) {
  const hours = [slot.start, slot.end].filter(Boolean).join('-');
  const audience = slot.groups && `(${slot.groups.join(', ')})`;
  const day = {
    at: () => [slot.date, slot.dateTo].filter(Boolean).map(formatDate).join(' - '),
    week: () => `week ${slot.weekFrom}${slot.weekTo > slot.weekFrom ? `-${slot.weekTo}` : ''}`,
    weekly: () => `every ${WEEKDAY_OUT[slot.weekday - 1]}`,
    tbd: () => 'tbd',
  }[slot.type]();
  return [day, hours, audience].filter(Boolean).join(' ');
}
