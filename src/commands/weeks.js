import { b, code } from '../core/format.js';
import { buildWeeks, weekdayOf } from '../kb/calendar.js';
import { slotText } from '../kb/present.js';
import { parseDate } from '../kb/when.js';

const USAGE = 'jarvis weeks <first Monday> <how many> [<break from>-<to> ...]';
const EXAMPLE = 'jarvis weeks 05.10.2026 14 21.12-03.01';

/** `05.10.2026 14 21.12-03.01`: the first Monday, how many weeks, and the breaks. */
function readWeeks(args, today) {
  const day = (text) => {
    const read = parseDate(text, { today });
    return read.ok ? read.date : '';
  };
  const first = day(args[0]);
  const count = Number(args[1]);
  const breaks = args.slice(2).map((range) => {
    const [from, to] = range.split('-').map(day);
    return { from, to };
  });
  const ok = first && weekdayOf(first) === 1 && count >= 1 && count <= 30 && breaks.every((x) => x.from && x.to && x.from <= x.to);
  return ok ? buildWeeks(first, count, breaks) : undefined;
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'weeks',
  summary: 'Admin: number the weeks, or show their dates.',
  usage: USAGE,
  man:
    `${code(EXAMPLE)} numbers the weeks: the first Monday, how many, and the breaks, which get no number.\n` +
    `${code('jarvis weeks')} alone shows the dates of each week.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length || /^\d/.test(args[0]),
  run: (ctx) => {
    const { kb, cal } = ctx.kb;
    if (ctx.args.length) {
      const read = readWeeks(ctx.args, cal().today);
      if (!read) return `Write ${code(USAGE)}, such as ${code(EXAMPLE)}. The first day has to be a Monday.`;
      kb.setWeeks(read);
    }
    const known = kb.weeks();
    if (!known.length) return `The weeks are not numbered yet. Write ${code(USAGE)}.`;
    return [b('Weeks'), ...known.map((w) => `- ${slotText({ type: 'week', weekFrom: w.n, weekTo: w.n }, cal())}`)].join('\n');
  },
};
