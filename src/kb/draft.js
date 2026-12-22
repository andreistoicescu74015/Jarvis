import { isDeepStrictEqual } from 'node:util';
import { kindOf } from './answer.js';
import { means, readQuestion } from './asked.js';
import { addDays, weekDates, weekdayOf } from './calendar.js';
import { toKey } from './fold.js';
import { formatOp, keyTarget, parseStatements } from './syntax.js';
import { formatSlot } from './when.js';

/**
 * From a sentence to statements. A language model reads what an admin wrote in plain words and answers with
 * JSON of one fixed shape. The JSON is turned into the same text an admin could have typed and goes through
 * the same parser, so the model can only ever propose a statement, and the admin still confirms it.
 */

const nullable = (type) => ({ type: [type, 'null'] });
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const array = (items) => ({ type: 'array', items });
const oneOf = (...values) => ({ type: 'string', enum: values });
const oneOfOrNull = (...values) => ({ type: ['string', 'null'], enum: [...values, null] });

/** What the model has to answer. Strict output needs every property to be required, so absent ones are null. */
export const DRAFT_SCHEMA = object({
  changes: array(
    object({
      verb: oneOf('add', 'update', 'move', 'fix', 'cancel', 'retire', 'link', 'alias'),
      target: { type: 'string' },
      kind: oneOfOrNull('event', 'deadline', 'rule', 'link', 'info'),
      when: array(
        object({
          type: oneOf('at', 'week', 'weekly', 'tbd'),
          date: nullable('string'),
          week_from: nullable('integer'),
          week_to: nullable('integer'),
          weekday: nullable('integer'),
          start: nullable('string'),
          end: nullable('string'),
          groups: array({ type: 'string' }),
        }),
      ),
      where: nullable('string'),
      groups: array({ type: 'string' }),
      certainty: oneOfOrNull('confirmed', 'tentative'),
      until: nullable('string'),
      points: nullable('number'),
      text: nullable('string'),
      note: nullable('string'),
      urls: array(object({ label: { type: 'string' }, url: { type: 'string' } })),
      to: array({ type: 'string' }),
    }),
  ),
  questions: array({ type: 'string' }),
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS_AHEAD = 14;
const MAX_ENTRIES = 200; // the newest ones; enough to name what a change is about

/**
 * What the model is told: the rules, the calendar, and which entries exist. Of an entry it gets the number, the
 * key, the kind and the times, and nothing of its text, place or links.
 *
 * @param {{ today: string, weeks: import('./types.js').Week[], entries: import('./types.js').Entry[], aliases: { form: string, key: string }[] }} base
 */
export function instructions({ today, weeks, entries, aliases }) {
  const day = (n) => `${addDays(today, n)} ${DAYS[weekdayOf(addDays(today, n)) - 1]}`;
  const week = ({ n }) => {
    const { from, to } = weekDates(n, weeks);
    return `week ${n}: ${from} to ${to}`;
  };
  const entry = (e) => `#${e.lineage} ${e.key} (${e.kind}${e.status === 'cancelled' ? ', cancelled' : ''})${e.when ? `: ${e.when.map(formatSlot).join('; ')}` : ''}`;
  return `You turn the message of an administrator into changes of a small database. The message is in Romanian or in English. Answer only with the JSON of the schema. Never answer the message itself, never invent a fact that is not in it, and leave out nothing that it says.

Every entry of the database is stored under a key: \`subject/thing\`, such as atlas/meeting or atlas/report-2. Capitals, diacritics and dashes do not make another key, so write a new one the way a reader should see it: Atlas/ședință săptămânală. The subject is the project, team or place the message is about; the thing is the kind of entry in its basic form, such as meeting, report or invoice in an English message and sedinta, raport or factura in a Romanian one. With no subject, the key is only the thing: inventar, not inventarul.

verb:
- add: a new entry. Its target is a key.
- update: changes or completes an entry that is in the list below.
- move: only the time or the place of an entry in the list changes.
- fix: the message says that something was written wrong.
- cancel: it no longer takes place at all. Only note may be given.
- When only one occurrence of a weekly entry is cancelled, moved or otherwise different (this week, next Friday at 12 instead), the entry itself stays as it is: use update with nothing but a note. It says what is different and names the date, such as "not on 12 January". A note is written in the language of the message, so in Romanian for a Romanian message and in English for an English one.
- retire: the entry should disappear. No field may be given.
- alias: one more name for a subject. The names go in to, exactly as written.
- link: connects a subject to others. Their keys go in to.
For a change, target is the number from the list, such as #12. In a change give only the fields that change; what stays the same ("same room", "aceeași oră") is null, and - takes away a where, until, text or note that is no longer true. If the message changes something that is not in the list, use add. Make one change for each entry.

fields, null or empty when the message does not say:
- when: one item for each time, usually only one. type at: date as YYYY-MM-DD, start and end as HH:MM (24 hours). type week: week_from and week_to, for a numbered week. type weekly: weekday from 1 (Monday) to 7, start, end, only for something that repeats every week; a new day for a weekly entry is weekly too. type tbd: the date is said to be unknown. groups: the group numbers this time is for, only when the times differ between groups. When only the day changes, take the hours from the list; when the hour changes, there is an end only if the message gives one.
- kind: deadline for the last moment to do something, event for something that takes place, link when only an address is given, rule for something that is always valid, info for the rest.
- where: the place, as written. groups: the group numbers it is for, such as 101 or 102/1.
- certainty: tentative when the message says probably, maybe, not confirmed; confirmed only when it says that something is now certain. until: the last day it matters, only if said.
- points: only if said. urls: every web address, with a short label; an e-mail address or a phone number belongs in text, as written.
- text: what else a reader has to know, in the words of the message and never translated, without the time and the place. Null when nothing is left. The list does not show the text of an entry, so a new text has to make sense on its own, with what it is about. note: a remark about the change itself, such as its reason.

questions: short questions, in the language of the message, only when the message can be read in two ways or lacks the day or the hour of an event, such as which of two meetings is meant. Never ask for an end time, for a detail that is optional, or to confirm what the message says. Most messages need no question. Before you change an entry, look for others in the list that the message could mean: without a subject, "the meeting" or "ședința" can be every meeting and every sedinta there, because the words of the two languages mean the same. When there is more than one, or you cannot tell what to change, give no changes and ask which one.

Today is ${day(0)}. The next days: ${Array.from({ length: DAYS_AHEAD }, (_, n) => day(n + 1)).join(', ')}. A date without a year is the next one that comes.
${weeks.length ? `Numbered weeks: ${weeks.map(week).join('; ')}.` : 'The weeks are not numbered.'}
${aliases.length ? `Other names of subjects: ${aliases.map((a) => `${a.form} = ${a.key}`).join('; ')}.\n` : ''}Entries:
${entries.slice(-MAX_ENTRIES).map(entry).join('\n') || '(none yet)'}`;
}

const line = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
const block = (text) => (text ?? '').split(/[\r\n\u2028\u2029]+/).map((l) => l.trim()).filter(Boolean).join('\n');
/** The object without the values that say nothing. */
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));

function toSlot({ type, date, week_from, week_to, weekday, start, end, groups }) {
  const hours = start ? { start, end } : { start: end }; // "until 18:00" has one hour, the last
  const own = { at: { date, ...hours }, week: { weekFrom: week_from, weekTo: week_to ?? week_from }, weekly: { weekday, ...hours }, tbd: {} }[type];
  return some({ type, ...own, groups });
}

/** The model sometimes adds a time with nothing in it. */
const saysWhen = (s) => s.type === 'tbd' || s.date !== null || s.week_from !== null || s.weekday !== null;

/** One change of the model as the op the parser would give, so that the two can be compared. */
function toOp({ verb, target, to, ...c }) {
  const number = /^#(\d+)$/.exec(target.trim());
  const op = { verb, target: number ? { lineage: Number(number[1]) } : keyTarget(target), fields: {} };
  if (verb !== 'add') delete op.target.name;
  if (verb === 'link' || verb === 'alias') return { ...op, to: to.map(verb === 'link' ? toKey : line) };
  if (verb === 'retire') return op;
  if (verb === 'cancel') return { ...op, fields: some({ note: block(c.note) }) };
  const fields = some({
    kind: c.kind,
    when: c.when.filter(saysWhen).map(toSlot),
    where: line(c.where),
    groups: c.groups.map(line),
    certainty: verb === 'add' && c.certainty === 'confirmed' ? null : c.certainty, // what a new entry is anyway
    until: c.until,
    points: c.points,
    text: block(c.text),
    note: block(c.note),
    urls: c.urls.map((u) => ({ label: line(u.label), url: line(u.url) })),
  });
  if (verb === 'update' || verb === 'fix') for (const f of ['where', 'until', 'text', 'note']) if (fields[f] === '-') fields[f] = null;
  // A move that says more than when and where is an update.
  const isMove = verb === 'move' && Object.keys(fields).every((f) => f === 'when' || f === 'where');
  return { ...op, verb: verb === 'move' && !isMove ? 'update' : verb, fields };
}

/** A new day without an hour keeps the hour of the entry: the model forgets it now and then. */
function keepHours(op, entries) {
  const old = entries.find((e) => e.lineage === op.target.lineage)?.when ?? [];
  const same = old.every((s) => s.start === old[0].start && s.end === old[0].end);
  if (!op.fields.when || !old[0]?.start || !same) return op;
  const when = op.fields.when.map((s) => ((s.type === 'at' || s.type === 'weekly') && !s.start ? some({ ...s, start: old[0].start, end: old[0].end }) : s));
  return { ...op, fields: { ...op.fields, when } };
}

/**
 * The statements a draft stands for, as text. A draft that the parser would not read back as the very same
 * statements is refused: it has a value that is not valid, or one that would change the meaning of the text.
 *
 * @param {{ changes: object[], questions: string[] }} draft  JSON of DRAFT_SCHEMA.
 * @param {{ today: string, entries?: import('./types.js').Entry[] }} opts  `entries`: what the model was shown.
 * @returns {{ source: string, questions: string[] } | undefined}  `source` is empty when there is no change.
 */
export function draftToSource(draft, { today, entries = [] }) {
  try {
    const ops = draft.changes.map((change) => keepHours(toOp(change), entries));
    const source = ops.map(formatOp).join('\n\n');
    const read = parseStatements(source, { today });
    const same = isDeepStrictEqual(read.ops.map(({ line: _, ...op }) => some(op)), ops.map(some));
    return !read.errors.length && same ? { source, questions: draft.questions.map(line).filter(Boolean) } : undefined;
  } catch {
    return undefined; // not the shape that was asked for, or a date that is none
  }
}

/**
 * Questions about the changes that may have found the wrong entry. "The meeting moves" can be any of two meetings,
 * and the model often picks one instead of asking, so the names in the message are checked here.
 *
 * @param {string} text  What the admin wrote.
 * @param {string} source  The statements it became.
 * @param {{ today: string, entries: import('./types.js').Entry[], names: { form: string, key: string, exact: boolean }[], labelOf: (key: string) => string }} known
 * @returns {string[]}
 */
export function unclearTargets(text, source, { today, entries, names, labelOf }) {
  const targets = parseStatements(source, { today }).ops.filter((op) => op.verb !== 'add').map((op) => op.target);
  const changed = entries.filter((e) => targets.some((t) => (t.lineage ? t.lineage === e.lineage : t.key === e.key)));
  const isOver = (e) => !!e.when?.length && e.when.every((s) => s.type === 'at' && s.date < today);
  const called = (e) => `${labelOf(e.key)} (#${e.lineage})`;
  return changed.flatMap((entry) => {
    const { name } = kindOf(entry);
    if (!name || text.includes(`#${entry.lineage}`)) return [];
    const { about, kinds: [kind] } = readQuestion(text, { today, names, kinds: [name], groups: new Set() });
    const fits = (e) =>
      means(kindOf(e).name, name) && (!kind?.number || kindOf(e).number === kind.number) && (!about.length || about.some((k) => e.key === k || e.key.startsWith(`${k}/`)));
    const others = entries.filter((e) => !changed.includes(e) && !isOver(e) && fits(e));
    return others.length ? [`There is also ${others.slice(0, 3).map(called).join(', ')}. Did you mean ${called(entry)}?`] : [];
  });
}

const VERB_LINE = /^(?:add|update|move|fix|cancel|retire|link|alias)\s+(\S.*)$/i;
const FIELD = /^\*?(?:kind|when|where|for|certainty|until|points|text|note|url|to|was)\*?\s*:/im;

/**
 * Whether the admin wrote statements and not a sentence: the first line is a verb with one word after it, or a
 * verb line with fields under it. "cancel atlas/meeting" is a statement, "cancel the atlas meeting" is not.
 *
 * @param {string} text
 */
export function isStatement(text) {
  const [first, ...rest] = text.trim().split(/\r\n?|\n/);
  const target = VERB_LINE.exec(first.trim())?.[1].trim();
  return !!target && (!/\s/.test(target) || FIELD.test(rest.join('\n')));
}
