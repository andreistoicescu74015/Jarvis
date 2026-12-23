import { b, code, esc, i } from '../core/format.js';
import { dayOf, weekDates, weekdayOf } from './calendar.js';
import { labelFor } from './label.js';
import { formatDate, formatSlot } from './when.js';
import { WORDS } from './words.js';

/**
 * Text for the knowledge base: times in the language of the reader, and in English everything an admin
 * confirms. What an admin wrote goes through `esc`.
 *
 * @typedef {import('./types.js').Calendar & { today: string, lang?: import('./words.js').Lang }} Cal
 *   `lang` is English unless it is given.
 */

const EXCERPT = 300; // characters of one value in a text that has many

/** A long value in part: its start, or what is around `at`, the place where it was changed. */
export function excerpt(text, at = 0) {
  if (text.length <= EXCERPT) return text;
  const from = at < EXCERPT / 2 ? 0 : at - EXCERPT / 4;
  const part = text.slice(from, from + EXCERPT);
  return `${from ? '[...] ' : ''}${from + EXCERPT < text.length ? `${part.replace(/\s+\S*$/, '')} [...]` : part}`;
}

/** '2026-11-19' as '19 November', with the year only when it is not the current one. */
export function dayText(date, { today, lang = 'en' }) {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${WORDS[lang].months[m - 1]}${today.slice(0, 4) !== date.slice(0, 4) ? ` ${y}` : ''}`;
}

/** Two days as '7-20 December' or '30 November - 6 December': what they share is said once. */
export function rangeText(from, to, cal) {
  if (from === to) return dayText(from, cal);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}-${dayText(to, cal)}`;
  const start = from.slice(0, 4) === to.slice(0, 4) ? { ...cal, today: from } : cal; // the year is said at the end
  return `${dayText(from, start)} - ${dayText(to, cal)}`;
}

/**
 * One time of an entry, with the dates of a numbered week when the calendar knows them.
 *
 * @param {import('./types.js').Slot} slot
 * @param {Cal} cal
 */
export function slotText(slot, cal) {
  const w = WORDS[cal.lang ?? 'en'];
  const one = (names, many, what) => `${names[many ? 1 : 0]} ${what}`;
  const hours = !slot.start ? '' : slot.end ? `, ${slot.start}-${slot.end}` : `${w.hour}${slot.start}`;
  let text;
  if (slot.dateTo) text = `${rangeText(slot.date, slot.dateTo, cal)}${hours}`;
  else if (slot.type === 'at') text = `${w.days[weekdayOf(slot.date) - 1]}, ${dayText(slot.date, cal)}${hours}`;
  else if (slot.type === 'weekly') text = `${w.every} ${w.days[slot.weekday - 1]}${hours}`;
  else if (slot.type === 'tbd') text = w.tbd;
  else {
    const many = slot.weekFrom !== slot.weekTo;
    const from = weekDates(slot.weekFrom, cal.weeks);
    const to = weekDates(slot.weekTo, cal.weeks);
    text = one(w.week, many, many ? `${slot.weekFrom}-${slot.weekTo}` : slot.weekFrom);
    if (from && to) text += ` (${rangeText(from.from, to.to, cal)})`;
  }
  return slot.groups?.length ? `${text} (${one(w.group, slot.groups.length > 1, slot.groups.join(', '))})` : text;
}

/** The value of one field as a reader sees it. */
function fieldText(field, value, cal) {
  const past = (s) => (s.type === 'at' && cal.now && (s.dateTo ?? s.date) < cal.now ? ' (past)' : '');
  if (field === 'when') return value.map((s) => `${slotText(s, cal)}${past(s)}`).join('; ');
  if (field === 'until') return dayText(value, cal);
  if (field === 'groups') return value.join(', ');
  if (field === 'urls') return value.map((u) => (u.label ? `${esc(u.label)}: ${u.url}` : u.url)).join('; ');
  return esc(String(value)).replaceAll('\n', '\n   ');
}

// The fields in the order they are shown, under the names the syntax gives them.
const FIELD_NAMES = { kind: 'kind', when: 'when', where: 'where', groups: 'for', certainty: 'certainty', until: 'until', points: 'points', text: 'text', note: 'note', urls: 'url' };

const CHANGES = { update: 'Update', move: 'Move', fix: 'Fix', cancel: 'Cancel', retire: 'Retire', undo: 'Undo' };
// What an undo did to an entry besides its fields, by the status it has now.
const UNDONE = { active: 'it is back', cancelled: 'it is cancelled again', retired: 'it was new, and is removed' };

/** The numbered weeks in one line. */
function calendarText({ weeks, breaks }, cal) {
  if (!weeks.length) return 'not numbered';
  const last = weeks.at(-1);
  const free = breaks.map((x) => rangeText(x.from, x.to, cal)).join(', ');
  return `week 1 starts on ${dayText(weeks[0].monday, cal)}, week ${last.n} on ${dayText(last.monday, cal)}; ${free ? `breaks: ${free}` : 'no breaks'}`;
}

/**
 * One step. For its author it is a plan, in full, because that is what is confirmed. With `cal.done` it is told to
 * somebody else afterwards: long values are cut, and what is gone is shown the way it was.
 */
function stepText(step, cal, labelOf) {
  const short = (text, at) => (cal.done ? excerpt(text, at) : text);
  if (step.verb === 'weeks') {
    const week = (e, calendar) => short(e.when.map((s) => slotText(s, { ...cal, ...calendar })).join('; '));
    const moved = step.moved.map((e) => `   ${i(`#${e.lineage}, ${esc(labelOf(e.key))}: ${week(e, step.after)} (was: ${week(e, step.before)})`)}`);
    if (step.hidden) moved.push(`   ${i(`and ${step.hidden} more`)}`);
    const is = step.after.weeks.length ? `Number the weeks: ${short(calendarText(step.after, cal))}` : 'Take the numbers off the weeks';
    const was = step.before.weeks.length || cal.done ? ` ${i(`(was: ${short(calendarText(step.before, cal))})`)}` : '';
    return [`${is}${was}`, ...(moved.length ? ['   these move with them:', ...moved] : [])].join('\n');
  }
  const name = b(esc(step.label ?? labelOf(step.key)));
  const line = (f, text) => `   ${FIELD_NAMES[f]}: ${text}`;
  if (step.verb === 'alias') return `${name} is ${step.gone ? 'no longer' : 'also'} called: ${short(step.to.map(esc).join(', '))}`;
  if (step.verb === 'link') return `${step.gone ? 'Unlink' : 'Link'} ${name} ${step.gone ? 'from' : 'to'}: ${short(step.to.map((k) => esc(labelOf(k))).join(', '))}`;
  const assumed = (f) => f === 'certainty' && step.after[f] === 'confirmed';
  if (step.verb === 'add') {
    const out = [`Add ${step.after.lineage ? `#${step.after.lineage} ` : ''}to ${name} (${code(step.key)})`];
    for (const f of Object.keys(FIELD_NAMES)) {
      if (step.after[f] !== undefined && !assumed(f)) out.push(line(f, short(fieldText(f, step.after[f], cal))));
    }
    if (step.created.length) out.push(`   ${i(`new: ${step.created.map((c) => c.key).join(', ')}`)}`);
    for (const e of step.similar) out.push(`   ${i(`#${e.lineage} (${e.kind}) is already there; to change it, use update #${e.lineage}`)}`);
    return out.join('\n');
  }
  const out = [`${CHANGES[step.verb]} #${step.before.lineage}, ${name}`];
  let changes = step.status !== step.before.status;
  if (step.before.status === 'cancelled' && step.status !== 'retired') out.push(`   ${i(step.status === 'cancelled' ? 'it stays cancelled' : 'no longer cancelled')}`);
  else if (step.verb === 'undo' && changes) out.push(`   ${i(UNDONE[step.status])}`);
  const whole = cal.done && (step.verb === 'cancel' || step.verb === 'retire' || (step.verb === 'undo' && changes));
  for (const f of Object.keys(FIELD_NAMES)) {
    const was = step.before[f] === undefined ? '' : fieldText(f, step.before[f], cal);
    const is = step.after[f] === undefined ? '' : fieldText(f, step.after[f], cal);
    if (was !== is) {
      let at = 0;
      while (at < was.length && was[at] === is[at]) at++;
      out.push(line(f, was ? `${short(is, at) || 'removed'} ${i(`(was: ${short(was, at)})`)}` : short(is)));
      changes = true;
    } else if (whole && is && !assumed(f)) out.push(line(f, short(is)));
  }
  if (!changes && step.verb !== 'cancel' && step.verb !== 'retire') out.push(`   ${i('nothing changes')}`);
  return out.join('\n');
}

/** A function giving the label of a key, known to the base or not yet. */
export const labeller = (kb) => (key) => kb.node(key)?.label ?? labelFor(key);

/** Every date with its year, because the year may be the mistake. */
const withYears = (cal) => ({ ...cal, now: cal.today, today: '' });

/** A change that was saved, for somebody who has not seen it. */
export const changeText = (step, cal, labelOf) => stepText(step, { ...withYears(cal), done: true }, labelOf);

/** What will be saved. */
export function previewText({ steps, replaces }, cal, labelOf) {
  const body = steps.map((s, n) => `${n + 1}. ${stepText(s, withYears(cal), labelOf)}`).join('\n');
  const instead = replaces ? `\n${i('The change you had not confirmed is dropped.')}` : '';
  return `${body}${instead}\n\nSend ${code('jarvis yes')} within 15 minutes to save, or ${code('jarvis no')} to drop it.`;
}

const SAVED = 5; // changes named after a save

/** What was saved, in short: the last change may not be the one its author had in mind. */
export function savedText(steps, cal, labelOf) {
  const one = (s) => {
    if (s.verb === 'weeks') return `the numbered weeks: ${calendarText(s.after, cal)}`;
    if (s.verb === 'alias' || s.verb === 'link') return `${b(esc(labelOf(s.key)))}: ${s.to.map(esc).join(', ')}`;
    const when = s.after.when && s.verb !== 'retire' ? `, ${fieldText('when', s.after.when, cal)}` : '';
    const where = s.after.where && s.after.where !== s.before?.where ? `, ${esc(s.after.where)}` : '';
    return `${b(esc(labelOf(s.key)))} ${DONE[s.verb]}${when}${where}`;
  };
  if (steps.length === 1) return `Saved: ${one(steps[0])}.`;
  const lines = steps.slice(0, SAVED).map((s) => `- ${one(s)}`);
  if (steps.length > SAVED) lines.push(i(`and ${steps.length - SAVED} more`));
  return `Saved ${steps.length} changes:\n${lines.join('\n')}`;
}

const list = (items) => items.map((x) => code(esc(x))).join(', ');
const WHEN_HELP = `examples: ${list(['20.11 14:00-16:00', '19.11 23:59', '3-5 feb', 'week 13-14', 'every fri 16:00', 'tbd'])}`;

/** What each problem means, for the admin who has to correct it. */
const PROBLEMS = {
  // how a statement is written
  'unknown-verb': (p) => `${code(esc(p.value))} is not a statement. Start with ${list(['add', 'update', 'move', 'fix', 'cancel', 'retire', 'link', 'alias'])}${p.line > 1 ? '. If the line belongs to the text above it, remove the empty line between them' : ''}`,
  'unexpected-line': (p) => `I do not know what "${esc(p.value)}" belongs to`,
  'bad-target': (p) => `after ${code(p.verb)} write what it is about, in at most three parts, such as ${code('atlas/meeting')}${p.verb === 'add' || p.verb === 'alias' || p.verb === 'link' ? '' : ` or ${code('#12')}`}`,
  'one-line': (p) => `put each field on its own line, under ${code(esc(p.value))}`,
  'unknown-field': (p) => `there is no field ${code(esc(p.value))}`,
  'field-not-allowed': (p) => `${code(p.verb)} has no field ${code(p.value)}`,
  'duplicate-field': (p) => `the field ${code(p.value)} is there twice`,
  'missing-field': (p) => `${code(p.value)} needs at least one of the fields ${list(p.anyOf)}`,
  'empty-value': (p) => `the field ${code(p.field)} is empty`,
  'bad-value': (p) => `${code(p.field)} can be ${list(p.allowed)}`,
  'bad-points': () => 'the points have to be a number',
  'bad-url': () => `write a link as ${code('url: Name = https://...')}`,
  'bad-key': (p) => `"${esc(p.value)}" cannot be a name`,
  'bad-group': (p) => `"${esc(p.value)}" is not a group; write ${code('101')} or ${code('101/2')}`,
  'bad-when': (p) => `I do not understand the date "${esc(p.value)}"; ${WHEN_HELP}`,
  'bad-date': (p) => (p.field === 'until' ? `I do not understand the day "${esc(p.value)}"; write only a date, such as ${code('until: 22.01')}` : `the day "${esc(p.value)}" does not exist`),
  'weekday-mismatch': (p, cal) => `${dayText(p.date, cal)} is a ${WORDS.en.days[p.expected - 1]}, but you wrote "${esc(p.value)}"`,
  'bad-time': (p) => `I do not understand the time in "${esc(p.value)}"; write ${code('14:00')} or ${code('14:00-16:00')}`,
  'reversed-range': (p) => `in "${esc(p.value)}" the end is not after the start`,
  'bad-week': () => 'weeks are counted from 1',
  // what a statement refers to
  'unknown-node': (p) => `I do not know ${code(p.key)}; add something about it first`,
  'alias-taken': (p) => `"${esc(p.form)}" already means ${code(p.key)}`,
  'unknown-entry': (p) => `there is no #${p.lineage}`,
  'no-entry': (p) => `there is no entry ${code(p.key)}; to find the right one, use ${code(`jarvis list ${p.subject ?? ''}`.trim())}`,
  'ambiguous-entry': (p) => `there is more than one under ${code(p.key)}: ${p.entries.map((e) => `#${e.lineage} (${e.kind})`).join(', ')}. Write the number instead, such as ${code(`#${p.entries[0].lineage}`)}`,
  'entry-twice': (p) => `#${p.lineage} is there twice; put its changes together`,
  'nothing-left': (p) => `#${p.lineage} would have nothing left; to remove it, use ${code(`retire #${p.lineage}`)}`,
  'was-mismatch': (p, cal) => `#${p.entry.lineage} is not "${p.was.when ? slotText(p.was.when[0], cal) : esc(p.was.where)}" but ${p.was.when ? fieldText('when', p.entry.when ?? [], cal) || 'without a date' : esc(p.entry.where ?? 'without a place')}`,
  // the confirmation
  'not-admin': () => 'only admins can change what is saved',
  empty: () => 'there is nothing to save in that',
  expired: () => 'the 15 minutes have passed; send it again',
  'nothing-pending': () => 'you have nothing to confirm here',
  'changed-meanwhile': () => 'the entries have changed since; send yours again to see what it would save',
  'nothing-to-undo': () => 'there is nothing to undo',
};

const SHOWN_PROBLEMS = 8;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function problemsText(problems, cal) {
  const text = (p) => `${p.line ? `line ${p.line}: ` : ''}${PROBLEMS[p.code](p, cal)}.`;
  if (problems.length === 1 && !problems[0].line) return capital(text(problems[0]));
  const lines = problems.slice(0, SHOWN_PROBLEMS).map((p) => `- ${text(p)}`);
  if (problems.length > SHOWN_PROBLEMS) lines.push(i(`and ${problems.length - SHOWN_PROBLEMS} more`));
  return `${b('Nothing was saved')}\n${lines.join('\n')}`;
}

/** The content of an entry on one line. */
function summary(e, cal) {
  const what = [e.when && fieldText('when', e.when, cal), e.where && esc(e.where), e.text && esc(e.text.split('\n')[0].slice(0, 80))];
  return what.filter(Boolean).join('; ') || (e.urls ?? []).map((u) => u.url).join(' ');
}

/** Entries as an admin manages them: with the number and the key to type. */
export function entriesText(entries, cal) {
  return entries.map((e) => `- #${e.lineage} ${code(e.key)} ${i(e.kind + (e.status === 'cancelled' ? ', cancelled' : '') + (e.until ? `, until ${dayText(e.until, cal)}` : ''))}: ${summary(e, cal)}`).join('\n');
}

export const DONE = { add: 'added', update: 'updated', move: 'moved', fix: 'fixed', cancel: 'cancelled', retire: 'retired', undo: 'undone' };

/** The value of one field the way it is typed. */
function typedText(field, value) {
  if (field === 'when') return value.map(formatSlot).join('; when: ');
  if (field === 'until') return formatDate(value);
  if (field === 'urls') return value.map((u) => (u.label ? `${esc(u.label)} = ${u.url}` : u.url)).join('; url: ');
  return fieldText(field, value);
}

/**
 * Every version of one entry, oldest first: all of the first one, and of the others what changed. The values can be
 * typed again as they are, because nothing else shows a version that is gone.
 *
 * @param {import('./types.js').Entry[]} versions
 * @param {Cal} cal
 * @param {(id: string) => string} [nameOf]  How a person is shown. Without it, nobody is.
 */
export function historyText(versions, cal, nameOf) {
  const change = (e, before) => {
    if (e.status === 'retired') return 'removed';
    const fields = Object.keys(FIELD_NAMES).filter((f) => JSON.stringify(e[f]) !== JSON.stringify(before[f]));
    const said = fields.map((f) => `${FIELD_NAMES[f]}: ${e[f] === undefined ? 'removed' : typedText(f, e[f])}`);
    if (e.status !== before.status) said.unshift(before.status === 'retired' ? UNDONE[e.status] : e.status === 'cancelled' ? 'cancelled' : 'no longer cancelled');
    return said.join('; ') || 'nothing changed';
  };
  return versions.map((e, n) => `- ${DONE[e.change]} on ${dayText(dayOf(e.at), cal)}${nameOf ? ` by ${nameOf(e.by)}` : ''}: ${change(e, versions[n - 1] ?? { status: 'active', certainty: 'confirmed' })}`).join('\n');
}
