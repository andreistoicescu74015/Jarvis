/**
 * Calendar arithmetic on 'YYYY-MM-DD' strings, and the numbering of the teaching weeks.
 *
 * A date is computed as its midnight in UTC, where every day has 24 hours. In local time the two
 * daylight-saving days have 23 and 25, and adding days across them can land on the wrong date.
 */

const DAY_MS = 86_400_000;

const toMs = (date) => Date.parse(`${date}T00:00:00Z`);
const toDate = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Whether a 'YYYY-MM-DD' string names a day that exists. JS rolls an impossible day forward
 * (31 November becomes 1 December), so the date has to print back as it was given.
 *
 * @param {string} date
 * @returns {boolean}
 */
export function isDate(date) {
  const ms = toMs(date);
  return !Number.isNaN(ms) && toDate(ms) === date;
}

/**
 * @param {string} date
 * @param {number} n  Days to add; negative goes back.
 * @returns {string}
 */
export function addDays(date, n) {
  return toDate(toMs(date) + n * DAY_MS);
}

/**
 * @param {string} date
 * @returns {number} 1 = Monday ... 7 = Sunday.
 */
export function weekdayOf(date) {
  return new Date(toMs(date)).getUTCDay() || 7;
}

/**
 * Number the teaching weeks. A week whose Monday to Friday all fall in breaks gets no number and the
 * count goes on after it; a week with at least one day outside the breaks is a teaching week.
 *
 * @param {string} firstMonday
 * @param {number} count  How many teaching weeks to number.
 * @param {{ from: string, to: string }[]} breaks  Both ends included; breaks may touch or overlap.
 * @returns {import('./types.js').Week[]}
 */
export function buildWeeks(firstMonday, count, breaks) {
  if (!isDate(firstMonday) || weekdayOf(firstMonday) !== 1) throw new Error(`not a Monday: ${firstMonday}`);
  const isFree = (date) => breaks.some((b) => b.from <= date && date <= b.to);
  const weeks = [];
  for (let monday = firstMonday; weeks.length < count; monday = addDays(monday, 7)) {
    const taught = [0, 1, 2, 3, 4].some((n) => !isFree(addDays(monday, n)));
    if (taught) weeks.push({ n: weeks.length + 1, monday });
  }
  return weeks;
}

/**
 * @param {string} date
 * @param {import('./types.js').Week[]} weeks
 * @returns {number | undefined} The teaching week the date is in, Saturday and Sunday included.
 */
export function weekOf(date, weeks) {
  return weeks.find((w) => w.monday <= date && date <= addDays(w.monday, 6))?.n;
}

/**
 * @param {number} n
 * @param {import('./types.js').Week[]} weeks
 * @returns {{ from: string, to: string } | undefined} Monday to Sunday of teaching week `n`.
 */
export function weekDates(n, weeks) {
  const week = weeks.find((w) => w.n === n);
  return week && { from: week.monday, to: addDays(week.monday, 6) };
}

/**
 * @param {number} ms
 * @returns {string} The day an instant falls on, by the server's clock.
 */
export function dayOf(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
