import { b, code, esc } from '../core/format.js';
import { buildWeeks, weekdayOf } from '../kb/calendar.js';
import { previewText, problemsText, slotText } from '../kb/present.js';
import { parseDate } from '../kb/when.js';

const USAGE = 'jarvis weeks <first Monday> <how many> [<break from>-<to> ...]';
const EXAMPLE = 'jarvis weeks 05.10.2026 14 21.12-03.01';
const MAX_WEEKS = 60;

/**
 * `05.10.2026 14 21.12-03.01`: the first Monday, how many weeks, and the breaks. A break without a year is
 * the one that comes after the first Monday.
 *
 * @returns {import('../kb/types.js').Calendar | string}  What is wrong, as a sentence, when it cannot be read.
 */
function readWeeks(args, today) {
  const day = (text, from) => {
    const read = parseDate(text ?? '', { today: from });
    return read.ok ? read.date : '';
  };
  const first = day(args[0], today);
  if (!first) return `I do not understand the day ${code(esc(args[0]))}.`;
  if (weekdayOf(first) !== 1) return 'The first day has to be a Monday.';
  const count = /^\d+$/.test(args[1] ?? '') ? Number(args[1]) : 0;
  if (count < 1 || count > MAX_WEEKS) return `After the first Monday write how many weeks there are, from 1 to ${MAX_WEEKS}.`;
  const breaks = args.slice(2).map((range) => {
    const [from, to = from] = range.split(/[-\u2010-\u2015\u2212]/).map((text) => day(text, first)); // phones write long dashes
    return { from, to };
  });
  if (!breaks.every((x) => x.from && x.to && x.from <= x.to)) return `Write a break as ${code('21.12-03.01')}, the first and the last free day, or as one day.`;
  if (new Set(breaks.map((x) => x.from)).size < breaks.length) return 'Two breaks start on the same day. Write them as one.';
  return { weeks: buildWeeks(first, count, breaks), breaks };
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'weeks',
  summary: 'Number the weeks, or show their dates.',
  usage: USAGE,
  details:
    `${code(EXAMPLE)} numbers the weeks: the first Monday, how many, and the breaks. A week whose days from Monday to Friday are all free gets no number.\n` +
    `${code('jarvis weeks')} alone shows the dates of each week.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length || /^\d/.test(args[0]),
  run: (ctx) => {
    const { editor, cal, labelOf } = ctx.kb;
    if (ctx.args.length) {
      const read = readWeeks(ctx.args, cal().today);
      if (typeof read === 'string') return `${read} Example: ${code(EXAMPLE)}.`;
      const plan = editor.proposeCalendar(read, `weeks ${ctx.rest}`);
      return plan.problems ? problemsText(plan.problems, cal()) : previewText(plan, cal(), labelOf);
    }
    const { weeks } = cal();
    if (!weeks.length) return `The weeks are not numbered. If you count them, write ${code(USAGE)}.`;
    return [b('Weeks'), ...weeks.map((w) => `- ${slotText({ type: 'week', weekFrom: w.n, weekTo: w.n }, cal())}`)].join('\n');
  },
};
