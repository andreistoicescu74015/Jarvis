import { b, esc, i, page } from '../core/format.js';
import { dayOf } from './calendar.js';
import { movedBy } from './edit.js';
import { changeText, dayText, DONE, excerpt, labeller } from './present.js';

/**
 * What was saved in the last days, for the owner, who has not seen it. A change reads the way its author
 * confirmed it.
 *
 * @typedef {ReturnType<ReturnType<import('../store/kb.js').createKb>['batchesSince']>[number]} Batch
 */

const MOVED = 10; // entries named under new week numbers
const NEWEST = 5; // saves named in short
const NAME = 40; // characters of a name in short
const ROOM = 5000; // characters. WhatsApp does not send a message that is too long, and then nothing would come.

/** What a batch did, as the steps of a plan. New nodes and what they are part of come with an entry, and are left out. */
function stepsOf({ id, changes }, kb) {
  const steps = [];
  for (const { subject, before, after } of changes) {
    const it = after ?? before;
    if (subject === 'entry') {
      if (before) steps.push({ verb: after.change, key: after.key, before, after, status: after.status });
      else steps.push({ verb: 'add', key: after.key, after, created: [], similar: [] });
    } else if (subject === 'weeks') {
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      const { shown, hidden } = page(movedBy(before, after, kb.headsAt(id)), { limit: MOVED });
      steps.push({ verb: 'weeks', before, after, moved: shown, hidden });
    } else if (subject === 'alias' || it.rel === 'related') {
      const [verb, key, to] = subject === 'alias' ? ['alias', it.key, it.form] : ['link', it.src, it.dst];
      const last = steps.at(-1);
      if (last?.verb === verb && last.key === key) last.to.push(to);
      else steps.push({ verb, key, to: [to], gone: !after });
    }
  }
  return steps;
}

/** The batches that changed something, with their steps. @param {Batch[]} batches */
export const savesOf = (batches, kb) => batches.map((batch) => ({ ...batch, steps: stepsOf(batch, kb) })).filter((s) => s.steps.length);

/** A name in short. */
export const shortName = (name) => esc(name.length > NAME ? `${name.slice(0, NAME).trimEnd()} [...]` : name);

/** One save on one line: an entry it changed, or else the first thing, and how many more. */
function saveLine({ steps, undoes }, labelOf) {
  const first = steps.find((s) => s.after?.lineage) ?? steps[0];
  const what = first.after?.lineage
    ? `#${first.after.lineage} ${shortName(labelOf(first.key))}, ${DONE[first.verb]}`
    : `${first.verb === 'weeks' ? 'the numbered weeks' : `${shortName(labelOf(first.key))}, ${first.verb === 'alias' ? 'other names' : 'links'}`}${undoes ? ', undone' : ''}`;
  return steps.length > 1 ? `${what}, and ${steps.length - 1} more` : what;
}

/**
 * The saves in short: how many each person made, and a line for each of the newest.
 *
 * @param {ReturnType<typeof savesOf>} saves  Newest first.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string, nameOf: (id: string) => string }} opts  `nameOf`: how a person is shown.
 */
export function savesText(saves, kb, { today, nameOf }) {
  const labelOf = labeller(kb);
  const newest = saves.slice(0, NEWEST);
  return [...new Set(saves.map((s) => nameOf(s.by)))]
    .flatMap((who) => {
      const theirs = saves.filter((s) => nameOf(s.by) === who);
      const lines = theirs.filter((s) => newest.includes(s)).map((s) => `- ${dayText(dayOf(s.at), { today })}: ${saveLine(s, labelOf)}`);
      return [`${b(who)}, ${theirs.length} ${theirs.length === 1 ? 'save' : 'saves'}`, ...lines];
    })
    .join('\n');
}

/**
 * Every change of the saves, with the old and the new values. What does not fit is counted.
 *
 * @param {ReturnType<typeof savesOf>} saves  Newest first.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string, nameOf: (id: string) => string }} opts
 */
export function changesText(saves, kb, { today, nameOf }) {
  const cal = { ...kb.calendar(), today };
  const labelOf = labeller(kb);
  const changes = saves.flatMap((save) => save.steps.map((step) => ({ save, text: `- ${changeText(step, cal, (key) => excerpt(labelOf(key)))}` })));
  let room = ROOM;
  const shown = [];
  for (const change of changes) {
    if (change.text.length > room) continue;
    room -= change.text.length;
    shown.push(change);
  }
  const title = ({ by, at, undoes }) => `${b(nameOf(by))}, ${dayText(dayOf(at), cal)}, ${new Date(at).toTimeString().slice(0, 5)}${undoes ? ', with undo' : ''}`;
  const lines = shown.map(({ save, text }, n) => (save === shown[n - 1]?.save ? text : `${title(save)}\n${text}`));
  if (shown.length < changes.length) lines.push(i(`and ${changes.length - shown.length} more`));
  return lines.join('\n');
}
