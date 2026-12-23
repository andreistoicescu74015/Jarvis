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

/** Read '14:00', '14:00-16:00', '14.00' or '14-16'. An hour alone needs its minutes: "19.11 14" may be a typo. */
function readHours(text) {
  if (!text) return { ok: true, hours: {} };
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?: ?- ?(\d{1,2})(?:[:.](\d{2}))?)?$/.exec(text);
  if (!m || (!m[2] && !m[3])) return fail('bad-time');
  const clock = (h, min = '00') => (h < 24 && min < 60 ? `${h.padStart(2, '0')}:${min}` : '');
  const start = clock(m[1], m[2]);
  if (!m[3]) return start ? { ok: true, hours: { start } } : fail('bad-time');
  const end = clock(m[3], m[4]);
  if (!start || !end) return fail('bad-time');
  return start < end ? { ok: true, hours: { start, end } } : fail('reversed-range');
}

/**
 * Read a comma-separated audience: '101, 102/1'.
 *
 * @param {string} text
 * @returns {{ ok: true, groups: string[] } | { ok: false, code: 'bad-group', value: string }}
 */
export function parseGroups(text) {
  const groups = text.split(',').map((g) => g.trim());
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
  const audience = /\(([^()]*)\)$/.exec(written);
  const time = readTime(clean(audience ? written.slice(0, audience.index) : written), today);
  if (!time.ok || !audience) return time;
  const read = parseGroups(audience[1]);
  return read.ok ? { ok: true, slot: { ...time.slot, groups: read.groups } } : read;
}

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
