import { readFileSync } from 'node:fs';
import { b, bullet, code, i, page } from '../core/format.js';
import { friendlyId } from '../core/people.js';
import { byDay, current, during } from '../kb/answer.js';
import { addDays, dayOf } from '../kb/calendar.js';
import { dayText, slotText } from '../kb/present.js';
import { changesText, savesOf, savesText, shortName } from '../kb/report.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

const DAYS = 14; // as many as there are daily copies
const SOON = 3; // days ahead
const NAMED = 3; // entries of these days that are named
const NOBODY = `Nobody else changed anything in the last ${DAYS} days.`;

const since = () => Date.now() - DAYS * 86_400_000;

/** What the others saved lately, newest first. */
const savesOfOthers = (ctx) => savesOf(ctx.kb.kb.batchesSince(since()).filter((s) => !ctx.admins.isOwner(s.by)), ctx.kb.kb);

/** How the texts of the report show people and days. */
const shownAs = (ctx) => ({ today: ctx.kb.cal().today, nameOf: (id) => friendlyId(ctx.resolveUser(id)) });

const PROBLEMS = {
  refused: 'GitHub refuses the token, which may have expired',
  'used up': 'the credits of this month are used up',
  unreachable: 'GitHub Copilot cannot be reached',
};

/** What waits for the owner, starting with what can be settled from the phone. */
function alerts(ctx, words) {
  const { kb, labelOf } = ctx.kb;
  const cal = ctx.kb.cal();
  const { today } = cal;
  const out = [];
  const saved = new Set(kb.lastSaves().map((s) => ctx.resolveUser(s.by))); // also before `used` was recorded
  for (const { id, at, used } of ctx.admins.list()) {
    if (used || saved.has(ctx.resolveUser(id)) || !(at < since())) continue;
    const who = friendlyId(id);
    const typed = ctx.resolveUser(who) === ctx.resolveUser(id) ? who : id; // the id of an account needs its ending
    out.push(`${b(who)} has been an admin since ${dayText(dayOf(at), cal)} and has not written to me since. If the number is wrong: ${code(`jarvis admin remove ${typed}`)}`);
  }
  const unsure = current(kb, today).filter((e) => e.status === 'active' && e.certainty === 'tentative');
  const { shown, hidden } = page(byDay(during(unsure, { from: today, to: addDays(today, SOON) }, cal), today, cal), { limit: NAMED });
  for (const e of shown) out.push(`Not confirmed yet: #${e.lineage} ${shortName(labelOf(e.key))}, ${slotText(e.when[0], cal)}`);
  if (hidden) out.push(`Not confirmed yet either: ${hidden} more in the next ${SOON} days`);
  if (ctx.server) {
    const day = ctx.server.lastCopy();
    if (!day) out.push('There is no daily copy of the data. The disk of the server may be full.');
    else if (day < addDays(today, -1)) out.push(`The last daily copy of the data is of ${dayText(day, cal)}. The disk of the server may be full.`);
  }
  if (words.problem) out.push(`Plain words after ${b('save')} do not work: ${PROBLEMS[words.problem]}. The fixed form works.`);
  return out;
}

/** What is saved and switched on. `words` is known only when the owner asks. */
function facts(ctx, words = {}) {
  const { kb, draft, cal, labelOf } = ctx.kb;
  const { weeks, today } = cal();
  const others = ctx.admins.list().filter((a) => !a.owner).length;
  const commit = process.env.JARVIS_COMMIT?.slice(0, 7);
  const undated = words.asked ? current(kb, today).filter((e) => e.status === 'active' && e.when?.some((s) => s.type === 'tbd')) : [];
  const plain = !draft ? b('off') : words.problem ? b('not working') : `${b('on')}${words.left === undefined ? '' : `, ${words.left}% of the credits of this month left`}`;
  return [
    b('Status'),
    bullet([
      `Entries: ${b(String(kb.heads().length))}`,
      ...(undated.length ? [`Without a date: #${undated[0].lineage} ${shortName(labelOf(undated[0].key))}${undated.length > 1 ? `, and ${undated.length - 1} more` : ''}`] : []),
      `Admins, besides the owner: ${b(String(others))}`,
      `Plain words after ${b('save')}: ${plain}`,
      `Numbered weeks: ${b(weeks.length ? `1-${weeks.at(-1).n}` : 'none')}`,
      `Version: ${b(version)}${commit ? ` (${commit})` : ''}`,
    ]),
  ].join('\n');
}

/**
 * What Jarvis holds and what is switched on. The owner also sees, in a private chat, what needs attention and what
 * the others saved: it names people, so nobody else gets it. Read-only.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'status',
  summary: 'Show what is saved, what is switched on, and the version.',
  usage: 'jarvis status | status changes',
  details:
    'Counts the entries and the people, and shows whether plain words are on, how the weeks are numbered, and which version runs.\n' +
    `In a private chat the owner also sees who saved what in the last ${DAYS} days, and before that what needs attention: an admin who was added ${DAYS} days ago and has not written since, ` +
    `entries of the next ${SOON} days that are not confirmed, a daily copy that was not made, and plain words that do not work. ` +
    `${code('jarvis status changes')} shows the old and the new value of each change.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'changes'),
  run: async (ctx) => {
    const isAlone = ctx.isOwner && ctx.level === 'private';
    if (ctx.args.length) {
      if (!ctx.isOwner) return 'Not allowed: only the owner can see that.';
      if (!isAlone) return 'I show the changes only in a private chat.';
      const saves = savesOfOthers(ctx);
      return saves.length ? `${b(`Changed by others, last ${DAYS} days`)}\n${changesText(saves, ctx.kb.kb, shownAs(ctx))}` : NOBODY;
    }
    if (!isAlone) return `${facts(ctx)}${ctx.isOwner ? `\n${i('In a private chat I show you more.')}` : ''}`;

    const words = { asked: true, ...(await ctx.server?.credits?.()) };
    const waiting = alerts(ctx, words);
    const saves = savesOfOthers(ctx);
    return [
      waiting.length ? `${b('Needs your attention')}\n${bullet(waiting)}` : '',
      saves.length
        ? `${b(`Changed by others, last ${DAYS} days`)}\n${savesText(saves, ctx.kb.kb, shownAs(ctx))}\n${code('jarvis status changes')} shows the old and the new values.`
        : `${waiting.length ? '' : `${b('All is well.')} `}${NOBODY}`,
      facts(ctx, words),
    ].filter(Boolean).join('\n\n');
  },
};
