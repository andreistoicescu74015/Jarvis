import { b, bullet, code, esc, i, mono, page } from '../core/format.js';
import { buildWeeks, weekdayOf } from '../kb/calendar.js';
import { isStatement } from '../kb/draft.js';
import { toKey } from '../kb/fold.js';
import { entriesText, historyText, previewText, problemsText, slotText } from '../kb/present.js';
import { parseDate } from '../kb/when.js';

const PAGE = 20; // entries in one listing

const WEEKS_USAGE = 'jarvis announce weeks <first Monday> <how many> [<break from>-<to> ...]';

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

function weeks(ctx) {
  const { kb, cal } = ctx.kb;
  if (ctx.args.length > 1) {
    const read = readWeeks(ctx.args.slice(1), cal().today);
    if (!read) return `Write ${code(WEEKS_USAGE)}, such as ${code('jarvis announce weeks 05.10.2026 14 21.12-03.01')}. The first day has to be a Monday.`;
    kb.setWeeks(read);
  }
  const known = kb.weeks();
  if (!known.length) return `The weeks are not numbered yet. Write ${code(WEEKS_USAGE)}.`;
  return [b('Weeks'), ...known.map((w) => `- ${slotText({ type: 'week', weekFrom: w.n, weekTo: w.n }, cal())}`)].join('\n');
}

function list(ctx) {
  const { kb, cal } = ctx.kb;
  const typed = ctx.args[1] ?? '';
  const number = /^#(\d+)$/.exec(typed);
  if (number) {
    const versions = kb.history(Number(number[1]));
    if (!versions.length) return `There is no ${code(typed)}.`;
    return [`${b(`History of ${typed}`)} ${code(versions[0].key)}`, historyText(versions, cal())].join('\n');
  }
  const key = toKey(typed);
  const all = kb.heads().filter((e) => !key || e.key === key || e.key.startsWith(`${key}/`));
  if (!all.length) return 'There are no announcements here.';
  const { shown, hidden } = page(all.reverse(), { limit: PAGE });
  const out = [b(`Announcements (${all.length})`), entriesText(shown, cal())];
  if (hidden) out.push(i(`The newest ${shown.length}. Narrow it down with ${code('jarvis announce list atlas')}.`));
  return out.join('\n');
}

/** Text for a monospace block, where only the backtick is markup. What else `esc` adds would end up in the copy. */
const copyable = (text) => esc(text).replace(/([*_~])\u200b/g, '$1');

/** Plain words: the statements they became go the same way as typed ones, and are shown so that they can be corrected. */
async function fromPlainWords(ctx) {
  const { editor, cal, labelOf, draft } = ctx.kb;
  const { source, questions = [] } = await draft(ctx.rest);
  const asked = questions.length ? `${b('I am not sure about this:')}\n${bullet(questions.map(esc))}` : '';
  if (!source) {
    if (asked) return `${asked}\nSend it again with the answer. Nothing was saved.`;
    return `I could not turn that into a change. Try other words, or write the statements yourself: ${code('jarvis man announce')} shows how. Nothing was saved.`;
  }
  const { steps, problems } = editor.propose(source);
  const shown = problems ? problemsText(problems, cal()) : previewText(steps, cal(), labelOf);
  return [shown, asked, `To correct it, change these lines and send them after ${code('jarvis announce')}:\n${mono(copyable(source))}`].filter(Boolean).join('\n\n');
}

/**
 * Edit the knowledge base. Nothing is written here: the statements are shown back, and `jarvis yes`
 * from the same person in the same chat saves them.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'announce',
  summary: 'Admin: add, change or retire information.',
  usage: 'jarvis announce <what changed, in plain words> | announce <statements> | announce list [<subject>|#<number>] | announce undo | announce weeks [...]',
  man:
    `Write in plain words, in English or in Romanian: ${code('jarvis announce the atlas meeting moves to Friday at 15:00')}. Or write statements on the lines under the command. ` +
    `Jarvis shows what it understood and saves it only after you answer ${code('jarvis yes')}.\n` +
    `${code('add atlas/meeting')} adds, ${code('update')} changes, ${code('move')} changes the time or the place, ${code('fix')} corrects a mistake, ` +
    `${code('cancel')} cancels, ${code('retire')} removes it from the answers.\n` +
    `Under it go the fields, one on each line: ${code('when: fri 20.11 14:00-16:00')}, ${code('where: Room 2')}, ${code('for: 101, 102/1')}, ` +
    `${code('text: ...')}, ${code('url: Calendar = https://...')}, ${code('certainty: tentative')}, ${code('until: 22.01')}, ${code('points: 10')}.\n` +
    `A time can also be ${code('week 13-14')}, ${code('every fri 16:00-18:00')} or ${code('tbd')}. With ${code('was:')} the change is refused when the old value is not the one you think.\n` +
    `${code('alias atlas')} with ${code('to: new office')} gives the subject one more name.\n` +
    `${code('jarvis announce list atlas')} shows the entries with their numbers, and ${code('update #12')} changes that one.\n` +
    `${code('jarvis announce undo')} takes back the last save.\n` +
    `${code('jarvis announce weeks 05.10.2026 14 21.12-03.01')} numbers the weeks: the first Monday, how many, and the breaks.`,
  scope: { admin: true },
  requires: ['kb'],
  run: (ctx) => {
    const { editor, cal, labelOf } = ctx.kb;
    const sub = (ctx.args[0] ?? '').toLowerCase();
    if (!sub) return `Write what changed after the command. ${code('jarvis man announce')} shows how.`;
    if (sub === 'weeks') return weeks(ctx);
    if (sub === 'list') return list(ctx);
    if (sub === 'undo') {
      const { undone, problems } = editor.undo();
      return problems ? problemsText(problems, cal()) : `${b('Took back the last save:')}\n${undone.source}`;
    }
    if (ctx.kb.draft && !isStatement(ctx.rest)) return fromPlainWords(ctx);
    const { steps, problems } = editor.propose(ctx.rest);
    return problems ? problemsText(problems, cal()) : previewText(steps, cal(), labelOf);
  },
};
