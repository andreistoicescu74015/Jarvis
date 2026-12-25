import { b, code, esc, i, page } from '../core/format.js';
import { ahead, current } from './answer.js';
import { dayOf } from './calendar.js';
import { movedBy } from './edit.js';
import { inQuestion, labelFor } from './label.js';
import { CHANGES, changeText, gistText, countRo, dayText, excerpt, fieldText, moreText } from './present.js';
import { sayIn, WORDS } from './words.js';

/**
 * What was saved in the last days: who saved what, for the owner, who has not seen it, and what is new, for anybody who
 * asks. To the owner a change reads the way its author confirmed it.
 *
 * @typedef {ReturnType<ReturnType<import('../store/kb.js').createKb>['batchesSince']>[number]} Batch
 */

const MOVED = 10; // entries named under new week numbers
const NEWEST = 5; // saves named in short
const NEWS = 10; // entries that are new
const NOTE = 120; // characters of a note among them
const NAME = 40; // characters of a name in short
const REST = 20; // names that a list has left out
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

/**
 * The batches that changed something, with their steps, and with `isUndone` when somebody took them back later.
 *
 * @param {Batch[]} batches  Newest first.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 */
export function savesOf(batches, kb) {
  const undone = new Set(kb.batchesSince(batches.at(-1)?.at ?? Date.now()).map((x) => x.undoes));
  return batches.map((batch) => ({ ...batch, steps: stepsOf(batch, kb), isUndone: undone.has(batch.id) })).filter((s) => s.steps.length);
}

/** A function giving the label of a key, also of one that an undo has taken out of the base: the saves still have it. */
export function labellerOf(saves, kb) {
  const names = new Map(saves.flatMap((s) => s.changes).filter((c) => c.subject === 'node').map((c) => c.after ?? c.before).map((n) => [n.key, n.label]));
  return (key) => kb.node(key)?.label ?? names.get(key) ?? labelFor(key);
}

/** A name in short. */
export const shortName = (name) => esc(name.length > NAME ? `${name.slice(0, NAME).trimEnd()} [...]` : name);

/** Said of a save that no longer counts. @type {import('./words.js').Said} */
const UNDONE = [', taken back later', ', salvare retrasă ulterior'];

/** One save on one line: an entry it changed, or else the first thing, and how many more. */
function saveLine({ steps, undoes, isUndone }, labelOf, say) {
  const first = steps.find((s) => s.after?.lineage) ?? steps[0];
  const name = first.key && shortName(labelOf(first.key));
  const what = first.after?.lineage
    ? `#${first.after.lineage} ${name}, ${say(...CHANGES[first.verb].done)}`
    : `${first.verb === 'weeks' ? say('the numbered weeks', 'numerotarea săptămânilor') : `${name}, ${first.verb === 'alias' ? say('other names', 'alte nume') : say('connections', 'legături')}`}${undoes ? `, ${say(...CHANGES.undo.done)}` : ''}`;
  return `${what}${steps.length > 1 ? say(`, and ${steps.length - 1} more`, `, și încă ${steps.length - 1}`) : ''}${isUndone ? say(...UNDONE) : ''}`;
}

/**
 * The saves in short: how many each person made, and a line for each of the newest.
 *
 * @param {ReturnType<typeof savesOf>} saves  Newest first.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string, lang: import('./words.js').Lang, say: import('../core/dispatch.js').Ctx['say'], nameOf: (id: string) => string }} opts
 *   `nameOf`: how a person is shown.
 */
export function savesText(saves, kb, { today, lang, say, nameOf }) {
  const labelOf = labellerOf(saves, kb);
  const newest = saves.slice(0, NEWEST);
  return [...new Set(saves.map((s) => nameOf(s.by)))]
    .flatMap((who) => {
      const theirs = saves.filter((s) => nameOf(s.by) === who);
      const lines = theirs.filter((s) => newest.includes(s)).map((s) => `- ${dayText(dayOf(s.at), { today, lang })}: ${saveLine(s, labelOf, say)}`);
      return [`${b(who)}, ${say(`${theirs.length} ${theirs.length === 1 ? 'save' : 'saves'}`, countRo(theirs.length, 'salvare', 'salvări'))}`, ...lines];
    })
    .join('\n');
}

/**
 * Every change of the saves, with the old and the new values. What does not fit is counted.
 *
 * @param {ReturnType<typeof savesOf>} saves  Newest first.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {Parameters<typeof savesText>[2]} opts
 */
export function changesText(saves, kb, { today, lang, say, nameOf }) {
  const cal = { ...kb.calendar(), today, lang };
  const labelOf = labellerOf(saves, kb);
  const changes = saves.flatMap((save) => save.steps.map((step) => ({ save, text: `- ${changeText(step, cal, (key) => excerpt(labelOf(key)))}` })));
  let room = ROOM;
  const shown = [];
  for (const change of changes) {
    if (change.text.length > room) continue;
    room -= change.text.length;
    shown.push(change);
  }
  const title = ({ by, at, undoes, isUndone }) =>
    `${b(nameOf(by))}, ${dayText(dayOf(at), cal)}, ${new Date(at).toTimeString().slice(0, 5)}${undoes ? `${say(', with', ', cu')} ${code('undo')}` : ''}${isUndone ? say(...UNDONE) : ''}`;
  const lines = shown.map(({ save, text }, n) => (save === shown[n - 1]?.save ? text : `${title(save)}\n${text}`));
  if (shown.length < changes.length) lines.push(moreText(changes.length - shown.length, lang));
  return lines.join('\n');
}

/** What happened to an entry, as somebody who asks sees it. @type {Record<string, import('./words.js').Said>} */
const HAPPENED = { add: ['new', 'nou'], move: ['moved', 'mutat'] };

/** What the last change has replaced: "moved" alone does not say whether the day or the room is another one. */
function oldText(e, kb, cal) {
  const say = sayIn(cal.lang);
  const old = kb.history(e.lineage).at(-2);
  // What was corrected or taken back is not shown to everybody again: it was wrong, or never meant for them.
  if (!old || ['add', 'fix', 'undo'].includes(e.change)) return '';
  const isOther = (field) => old[field] && JSON.stringify(old[field]) !== JSON.stringify(e[field]);
  const parts = ['when', ...(e.when ? ['where'] : []), 'certainty'].filter(isOther).map((field) => (field === 'where' ? esc(old.where) : fieldText(field, old[field], cal)));
  return parts.length ? ` ${i(`(${say('was', 'înainte')}: ${parts.join(', ')})`)}` : '';
}

/**
 * What is new: the entries that were saved last and are not over, each on one line, as it is now.
 *
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {import('./present.js').Cal} cal
 * @param {(key: string) => string} labelOf
 * @returns {string}  Empty when nothing is saved that is not over.
 */
export function newsText(kb, cal, labelOf) {
  const say = sayIn(cal.lang);
  const all = ahead(current(kb, cal.today), cal).sort((x, y) => y.at - x.at || x.lineage - y.lineage);
  const { shown, hidden } = page(all, { limit: NEWS });
  const days = new Map();
  for (const e of shown) {
    const isOff = e.status === 'cancelled';
    const state = isOff ? say('cancelled', 'anulat') : [say(...(HAPPENED[e.change] ?? ['changed', 'schimbat'])), e.certainty === 'tentative' && fieldText('certainty', 'tentative', cal)].filter(Boolean).join(', ');
    const due = e.kind === 'deadline' && e.when ? `${WORDS[cal.lang].due.toLowerCase()} ` : '';
    const note = e.note ? `. ${i(esc(excerpt(e.note, 0, NOTE)))}` : '';
    const line = `- ${b(shortName(labelOf(e.key)))} (${state}): ${due}${gistText(e, cal)}${oldText(e, kb, cal)}${note}`;
    days.set(dayOf(e.at), [...(days.get(dayOf(e.at)) ?? []), line]);
  }
  const parts = [...days].map(([day, lines]) => `${say('Saved on', 'Salvat pe')} ${dayText(day, cal)}:\n${lines.join('\n')}`);
  if (!hidden) return parts.join('\n\n');
  // Those that are left out are older, and each can be asked about.
  const seen = new Set(shown.map((e) => e.key.split('/')[0]));
  const rest = [...new Set(all.slice(shown.length).map((e) => e.key.split('/')[0]).filter((key) => !seen.has(key)))].map(labelOf);
  const names = page(rest, { limit: REST });
  const about = rest.length ? `, ${say('about', 'despre')} ${names.shown.map(esc).join(', ')}${names.hidden ? say(` and ${names.hidden} more`, ` și încă ${names.hidden}`) : ''}` : '';
  const one = code(`jarvis ${esc(inQuestion(rest[0] ?? labelOf(all.at(-1).key.split('/')[0])))}`);
  if (hidden === 1) return [...parts, say(`And one more${about}: ${one}.`, `Și încă ceva${about}: ${one}.`)].join('\n\n');
  return [...parts, say(`And ${hidden} more${about}. Ask about one of them, such as ${one}.`, `Și încă ${hidden}${about}. Întreabă despre unul din ele, de exemplu ${one}.`)].join('\n\n');
}
