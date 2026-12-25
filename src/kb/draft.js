import { isDeepStrictEqual } from 'node:util';
import { isAbout, isIn, isKind, isPast, thingsIn } from './answer.js';
import { isSlip, isTranslation, isUsual, means, readQuestion, sameWord } from './asked.js';
import { addDays, weekDates, weekdayOf } from './calendar.js';
import { canonicalKey } from './edit.js';
import { fold, toKey } from './fold.js';
import { isEverydayWord, KINDS, spelled } from './label.js';
import { dayText, slotText } from './present.js';
import { formatOp, keyTarget, parseStatements, splitStatements, VERBS } from './syntax.js';
import { formatSlot, WEEKDAYS } from './when.js';
import { isQuestionWord, languageOf, sayIn, TIMES, WORDS } from './words.js';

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
          date_to: nullable('string'),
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
      replaces: { type: 'boolean' },
      to: array({ type: 'string' }),
    }),
  ),
  questions: array({ type: 'string' }),
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS_AHEAD = 14;
const MAX_ENTRIES = 200; // enough to name what a change is about

/**
 * What the model is told: the rules, the calendar, and which entries exist. Of an entry it gets the number, the
 * key, the kind and the times, and nothing of its text, place or links.
 *
 * @param {{ today: string, weeks: import('./types.js').Week[], entries: import('./types.js').Entry[], aliases: { form: string, key: string }[] }} base
 */
export function instructions({ today, weeks, entries, aliases, isInParts = false }) {
  const day = (n) => `${addDays(today, n)} ${DAYS[weekdayOf(addDays(today, n)) - 1]}`;
  const week = ({ n }, at) => {
    const { from, to } = weekDates(n, weeks);
    const free = at && addDays(weeks[at - 1].monday, 7); // the numbers skip the breaks
    return `${free && free < from ? `break: ${free} to ${addDays(from, -1)}; ` : ''}week ${n}: ${from} to ${to}`;
  };
  const entry = (e) => `#${e.lineage} ${e.key} (${e.kind}${e.status === 'cancelled' ? ', cancelled' : ''})${e.when ? `: ${e.when.map(formatSlot).join('; ')}` : ''}`;
  // When there are too many, the oldest that have passed are left out first.
  const hasPassed = (e) => e.until < today || e.when?.every((s) => (s.dateTo ?? s.date ?? weekDates(s.weekTo, weeks)?.to) < today);
  const passed = new Set(entries.filter(hasPassed).slice(0, Math.max(0, entries.length - MAX_ENTRIES)));
  return `You turn the message of an administrator into changes of a small database. The message is in Romanian or in English. Answer only with the JSON of the schema. Never answer the message itself, never invent a fact that is not in it, and leave out nothing that it says. Write its words without their typing mistakes, and do not mention those.

Every entry of the database is stored under a key: \`subject/thing\`, such as atlas/meeting or atlas/report-2. Capitals, diacritics and dashes do not make another key, so write a new one the way a reader should see it: Atlas/ședință săptămânală. The subject is the project, team or place the message is about; the thing is what the message calls it, in its basic form and never translated: meeting, report or invoice in an English message, sedinta, raport or factura in a Romanian one. With no subject, the key is only the thing, with what tells it apart from others of its kind: inventar, not inventarul; first aid course, not course.

verb:
- add: a new entry. Its target is a key.
- update: changes or completes an entry that is in the list below.
- move: only the time or the place of an entry in the list changes.
- fix: the message says that something was written wrong.
- cancel: it no longer takes place at all. Only note may be given: the reason, or what happens instead.
- When only one occurrence of a weekly entry is cancelled, moved or otherwise different (this week, next Friday at 12 instead), the entry itself stays as it is: use update with nothing but a note. It says what is different and names the date, such as "not on 12 January". A note is written in the language of the message, so in Romanian for a Romanian message and in English for an English one.
- retire: the entry should disappear. No field may be given.
- alias: one more name for a subject. The names go in to, exactly as written.
- link: connects a subject to others. Their keys go in to.
For a change, target is the number from the list, such as #12. In a change give only the fields that change; what stays the same ("same room", "aceeași oră") is null, and - takes away a where, until, text or note that is no longer true. Something that is not in the list needs add, also when an entry for the same team or place is there, and so does a message that begins with "New" or "Nou". Make one change for each thing, with everything the message says about it: what people have to do or bring for it belongs in its text.

fields, null or empty when the message does not say:
- when: one item for each time, usually only one. type at: date as YYYY-MM-DD, date_to as the last day only when it lasts several days in a row, start and end as HH:MM (24 hours). type week: week_from and week_to, for a numbered week. type weekly: weekday from 1 (Monday) to 7, start, end, only for something that repeats every week; a new day for a weekly entry is weekly too. The hours in which a place is open are no time: they go in text. type tbd: the date is said to be unknown. groups: the group numbers this time is for, only when the times differ between groups. When only the day changes, take the hours from the list; when the hour changes, there is an end only if the message gives one.
- kind: deadline for the last moment to do something, event for something that takes place, link when only an address is given, rule for something that is always valid, info for the rest.
- where: the place, as written. groups: the group numbers it is for, such as 101 or 102/1.
- certainty: tentative when the message says probably, maybe, not confirmed; confirmed only when it says that something is now certain. until: the last day it matters, only if said.
- points: only if said. urls: every web address, with a short label; an e-mail address or a phone number belongs in text, as written.
- text: what else a reader has to know, in the words of the message and never translated, without the time and the place. Null when nothing is left. The list does not show the text of an entry, so a new text has to make sense on its own, with what it is about. note: a remark about the change itself, such as its reason, and never a summary of it.
- replaces: true when what the entry said until now in its text, groups or links is no longer so: the message says no longer, from now on, instead, only ("nu mai", "de acum", "acum", "doar"). false when nothing old stops being true: one more detail, one more group, one more link.

questions: short questions, in the language of the message, only when the message can be read in two ways or lacks the day or the hour of an event, such as which of two meetings is meant. Never ask for an end time, for a detail that is optional, or to confirm what the message says. Most messages need no question. Before you change an entry, look for others in the list that the message could mean: without a subject, "the meeting" or "ședința" can be every meeting and every sedinta there, because the words of the two languages mean the same. When there is more than one, or you cannot tell what to change, give no changes and ask which one.
${isInParts ? `
The message comes in parts. Between them, in brackets, is what you answered: your question, or the changes you made of the message so far. Each part completes or corrects what stands before it. Give all the changes of the whole message, the way they should be after the last part, and leave out what a later part corrects.
` : ''}
Today is ${day(0)}. The next days: ${Array.from({ length: DAYS_AHEAD }, (_, n) => day(n + 1)).join(', ')}. A date without a year is the next one that comes.
${weeks.length ? `Numbered weeks: ${weeks.map(week).join('; ')}.` : 'The weeks are not numbered.'}
${aliases.length ? `Other names of subjects: ${aliases.map((a) => `${a.form} = ${a.key}`).join('; ')}.\n` : ''}Entries:
${entries.filter((e) => !passed.has(e)).slice(-MAX_ENTRIES).map(entry).join('\n') || '(none yet)'}`;
}

/** What the model reads: the messages of an admin about one change, each with what was answered to it. @param {{ text: string, shown?: string }[]} said */
export const promptOf = (said) => said.map(({ text, shown }) => (shown ? `${text}\n[Your answer: ${shown}]` : text)).join('\n');

const line = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
const block = (text) => (text ?? '').split(/[\r\n\u2028\u2029]+/).map((l) => l.trim()).filter(Boolean).join('\n');
/** The object without the values that say nothing. */
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));

function toSlot({ type, date, date_to, week_from, week_to, weekday, start, end, groups }) {
  const hours = start ? { start, end } : { start: end }; // "until 18:00" has one hour, the last
  const own = { at: { date, dateTo: date_to === date ? null : date_to, ...hours }, week: { weekFrom: week_from, weekTo: week_to ?? week_from }, weekly: { weekday, ...hours }, tbd: {} }[type];
  return some({ type, ...own, groups });
}

/** Whether a time says which day. The model sometimes gives one that does not. */
const hasDay = (s) => s.type === 'tbd' || !!(s.date ?? s.weekFrom ?? s.weekday);

const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The times of a change, completed with what the entry says already. The model forgets now and then the hour that
 * stays the same, or the day of a weekly entry, and a time for one group leaves the times of the others as they are.
 */
function toTimes(when, kind, { when: old = [], groups } = {}) {
  const oneHour = old.every((s) => s.start === old[0].start && s.end === old[0].end);
  const complete = (s) => {
    if (!hasDay(s) && s.start && old.length === 1) return some({ ...old[0], start: s.start, end: s.end });
    if ((s.type === 'at' || s.type === 'weekly') && !s.start && old[0]?.start && oneHour) return some({ ...s, start: old[0].start, end: old[0].end });
    // The time that one group keeps, given again without saying for whom.
    const kept = when.some((w) => w.groups.length) && old.find((t) => t.groups && isDeepStrictEqual(some({ ...t, groups: null }), s));
    return kept || s;
  };
  const times = when.map(toSlot).map(complete).filter(hasDay);
  const isSame = (s, t) => isDeepStrictEqual(t, s) || isDeepStrictEqual(t, some({ ...s, groups: null }));
  // "Every Monday" and the first of these Mondays say the same. For a deadline the date is what counts.
  const twice = times.flatMap((w) => times.filter((d) => w.type === 'weekly' && d.type === 'at' && weekdayOf(d.date) === w.weekday && d.start === w.start).map((d) => (kind === 'deadline' ? w : d)));
  const given = times.filter((s, n) => {
    // A group that comes at the time of the others needs no time of its own.
    if ([...times.slice(0, n), ...(s.groups ? old : [])].some((t) => isSame(s, t))) return false;
    // A date takes the place of the week that was known before.
    if (s.type === 'week' && times.some((t) => t.type === 'at') && old.some((t) => isSame(s, t))) return false;
    // What is always valid has no date that will be set.
    return !twice.includes(s) && !(s.type === 'tbd' && ['rule', 'link', 'info'].includes(kind));
  });
  const isGiven = (g) => given.some((s) => s.groups?.includes(g));
  if (!given.length || !given.every((s) => s.groups)) return given;
  const others = old.flatMap((s) => {
    const left = (s.groups ?? groups)?.filter((g) => !isGiven(g));
    return left?.length === 0 ? [] : [some({ ...s, groups: left })];
  });
  return [...others, ...given];
}

const TIME_WORDS = `${TIMES.en} ${TIMES.ro}`.split(' ');
const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/[^\s<>]*[^\s<>.,;:!?)]/g; // without the full stop after it

const isSmall = (word) => isQuestionWord(word) || isEverydayWord(word);

const sentencesOf = (text) => text.split(/(?<=[.!?]) +(?=\p{Lu})|\n/u);
const NO_DAYS = /^(?:martie|luna|lunii|lunil\w*)$/; // March and "the month" begin like Tuesday and Monday
/** The weekdays a sentence names, each one once, as one text to compare. */
const daysIn = (sentence) => [...new Set(wordsOf(sentence).filter((w) => !NO_DAYS.test(w)).map((w) => DAYS.findIndex((day) => means(w, fold(day)))).filter((n) => n >= 0))].join();

/**
 * The text of an entry after a change. A new detail stands beside the old text, but new hours for a day take the
 * place of the sentence about that day. A text that replaces takes the place of the sentence that speaks of the
 * same, or of the only one, and new opening hours take the place of all the old ones. When it is not clear which one
 * that is, nothing is taken away, and the admin is asked.
 */
function newText(was, is, replaces) {
  if (!replaces && fold(was).includes(fold(is))) return was;
  const newDays = sentencesOf(is).filter((s) => /\d/.test(s)).map(daysIn).filter(Boolean);
  let old = sentencesOf(was).filter((s) => newDays.includes(daysIn(s)));
  if (replaces && sentencesOf(was).length === 1) return is;
  if (replaces && !old.length) {
    const said = wordsOf(is).filter((w) => !isSmall(w) && !/\d/.test(w));
    old = sentencesOf(was).filter((s) => wordsOf(s).some((w) => said.some((v) => means(v, w) || means(w, v))));
    if (old.length > 1 && !(newDays.length && old.every(daysIn))) old = [];
  }
  return block(`${old.reduce((text, s) => text.replace(s, ''), was)}\n${is}`);
}

const dayIn = (text, today) => readQuestion(text, { today, names: [], things: [], groups: new Set() }).time?.from;

/** The remarks on a weekly entry after a change. Each is about its own day, and takes the place of an older one about that day. */
function newNote(was, is, replaces, today) {
  const days = sentencesOf(is).map((s) => dayIn(s, today)).filter(Boolean);
  if (replaces && !days.length) return is;
  if (fold(was).includes(fold(is))) return was;
  const old = sentencesOf(was).filter((s) => days.includes(dayIn(s, today)));
  return block(`${old.reduce((text, s) => text.replace(s, ''), was)}\n${is}`);
}

/** Whether a text has a number, such as the day of a date: "08" is also "8". */
const hasNumber = (text, n) => new RegExp(`(?<!\\d)0?${Number(n)}(?!\\d)`).test(text);

/** The fields of a change with what the entry has already, which the model is not shown. */
function besideOld({ when, ...fields }, old, replaces, today) {
  const out = { ...fields };
  const said = `${out.text ?? ''} ${out.note ?? ''}`;
  const isSaid = (s) =>
    [s.start?.slice(0, 2), s.date?.slice(8), s.dateTo?.slice(8)].filter(Boolean).every((n) => hasNumber(said, n)) && (!s.weekday || daysIn(said).includes(String(s.weekday - 1)));
  // "On 14 January it starts at 17:00" is one week, and "closed from 4 to 8 January" ends by itself. The entry goes on after it.
  if (when && !replaces && old.when?.every((s) => s.type === 'weekly') && when.every((s) => s.type === 'at' && isSaid(s))) return besideOld(out, old, replaces, today);
  if (out.until && !old.until && !old.when && hasNumber(said, out.until.slice(8))) delete out.until;
  // What is always valid has no time of its own. The model gives one for the hours or the days in which a place is open.
  if (when && (old.when || old.kind !== 'rule')) out.when = when;
  else if (when && !when.every(isSaid)) {
    const times = when.map((s) => slotText(s, { weeks: [], today, lang: languageOf(old.text ?? said) })).join('\n');
    if (out.note && !out.text) out.note = `${times}: ${out.note}`;
    else out.text = block(`${out.text ?? ''}\n${times}`);
  }
  if (old.text && out.text && out.text !== '-') out.text = newText(old.text, out.text, replaces);
  if (old.note && out.note && out.note !== '-' && old.when?.some((s) => s.type === 'weekly')) out.note = newNote(old.note, out.note, replaces, today);
  // The groups can also be said by the times. Without any, the entry is for everybody and this says for whom it is.
  const itsGroups = old.groups ?? old.when?.flatMap((s) => s.groups ?? []) ?? [];
  if (out.groups && !replaces) out.groups = [...new Set([...itsGroups, ...out.groups])];
  if (old.urls && out.urls && !replaces) out.urls = [...old.urls.filter((u) => !out.urls.some((v) => v.url === u.url)), ...out.urls];
  return out;
}

/** Whether a text says nothing that another one does not, such as the place "the lake" for a "picnic at the lake". */
const isRepeated = (text, other) => wordsOf(text).every((w) => isSmall(w) || wordsOf(other).some((o) => means(w, o)));

/**
 * Whether a note says that the entry itself is off, and at most why: "S-a anulat, nu mai vine nimeni." When it says what
 * is cancelled ("the bus is cancelled"), for whom or on what condition, the rest goes on.
 */
const saysOff = (note) => /^(?:(?:it|this|is|has|been|was|s|a|se|e|este|fost)\W+)*(?:cancell?ed|anulat[aei]?|anuleaza)\s*(?:$|[.,;:!(-]|because|since|due|as|fiindca|deoarece|pentru ca|din cauza)(?!.*\b(?:daca|if|unless|only|doar|numai)\b)/.test(fold(note).trim());

/** One change of the model as the op the parser would give, so that the two can be compared. */
function toOp({ verb, target, to, replaces, ...c }, entries, today) {
  const number = /^#(\d+)$/.exec(target.trim());
  const old = number && entries.find((e) => e.lineage === Number(number[1]));
  if (verb === 'link' || verb === 'alias') {
    // A name is given to a key: that of the subject, when the entry with this number is all there is about it.
    const [subject] = old?.key.split('/') ?? [];
    const key = entries.some((e) => e !== old && e.key.split('/')[0] === subject) ? old?.key : subject;
    return { verb, target: { key: keyTarget(key ?? target).key }, fields: {}, to: to.map(verb === 'link' ? toKey : line) };
  }
  const op = { verb, target: number ? { lineage: Number(number[1]) } : keyTarget(target), fields: {} };
  if (verb !== 'add') delete op.target.name;
  if (verb === 'retire') return op;
  const isOnce = old?.when?.length === 1 && old.when[0].type !== 'weekly' && !old.when[0].dateTo;
  const isOff = verb === 'update' && isOnce && saysOff(c.note) && !c.when.length && !c.where && !c.text;
  if (verb === 'cancel' || isOff) return { ...op, verb: 'cancel', fields: some({ note: block(c.note) }) };
  let fields = some({
    // The model repeats the kind, and not always the right one. A change can only make a deadline of an entry.
    kind: old && (c.kind !== 'deadline' || old.kind === 'deadline') ? null : c.kind,
    when: toTimes(c.when, c.kind ?? old?.kind, old || undefined),
    where: line(c.where),
    groups: c.groups.map(line),
    certainty: verb === 'add' && c.certainty === 'confirmed' ? null : c.certainty, // what a new entry is anyway
    until: c.until,
    points: c.points,
    text: block(c.text),
    note: block(c.note),
    urls: c.urls.map((u) => ({ label: line(u.label), url: line(u.url) })),
  });
  // A place that is there already, or that is the name itself, says nothing new.
  const isKnown = old?.where ? isRepeated(fields.where, old.where) && isRepeated(old.where, fields.where) : isRepeated(fields.where, old?.key ?? target);
  if (fields.where && isKnown && Object.keys(fields).length > 1) delete fields.where;
  if (old) fields = besideOld(fields, old, replaces, today);
  if (verb === 'update' || verb === 'fix') for (const f of ['where', 'until', 'text', 'note']) if (fields[f] === '-') fields[f] = null;
  // A new entry needs a time, a text or an address: "lost cards are on the second floor" gives only a place.
  if (verb === 'add' && !fields.when && !fields.text && !fields.urls) {
    fields.text = fields.where ?? fields.note;
    delete fields[fields.where ? 'where' : 'note'];
  }
  // A move that says more than when and where is an update.
  const isMove = verb === 'move' && Object.keys(fields).every((f) => f === 'when' || f === 'where');
  return { ...op, verb: verb === 'move' && !isMove ? 'update' : verb, fields };
}

/** Two changes of one entry as one, because the parser takes an entry once. */
function merged(changes) {
  const isEdit = (c) => ['update', 'move', 'fix'].includes(c.verb) && c.target.trim().startsWith('#');
  const out = [];
  for (const change of changes) {
    const at = isEdit(change) ? out.findIndex((c) => isEdit(c) && c.target.trim() === change.target.trim()) : -1;
    if (at < 0) {
      out.push(change);
      continue;
    }
    const both = Object.entries(change).map(([name, value]) => {
      const first = out[at][name];
      if (Array.isArray(value)) return [name, [...first, ...value]];
      return [name, (name === 'text' || name === 'note') && first && value ? `${first}\n${value}` : value || first];
    });
    out[at] = { ...Object.fromEntries(both), verb: 'update' };
  }
  return out;
}

/**
 * A name with the diacritics its words have in the message, because every answer shows it. The model leaves them out now
 * and then, and puts dashes where the message has spaces.
 */
function asWritten(name, text) {
  const said = text.normalize('NFC').toLowerCase();
  const marked = new Map((said.match(/\p{L}+/gu) ?? []).filter((w) => fold(w) !== w).map((w) => [fold(w), w]));
  const is = name.replace(/\p{L}+/gu, (word) => {
    const plain = word.toLowerCase();
    if (!marked.has(plain)) return word;
    const whole = spelled(plain) === plain ? marked.get(plain) : spelled(plain); // the usual words in their basic form
    return word === plain ? whole : whole[0].toUpperCase() + whole.slice(1);
  });
  return is === name ? name : is.replace(/(\p{L}+)-(?=(\p{L}+))/gu, (part, a, b) => (said.includes(`${a}-${b}`.toLowerCase()) ? part : `${a} `));
}

/**
 * A new entry under a subject that is saved with another name, such as "holiday" for `vacanta`, goes under the saved
 * one. When there is one entry like it, for the same thing or for the whole subject, it is a change of that entry.
 */
function underSaved(change, entries, names) {
  if (change.verb !== 'add') return change;
  const [subject, ...rest] = change.target.split('/');
  const words = wordsOf(subject);
  const isSame = (form) => wordsOf(form).length === words.length && words.every((w) => wordsOf(form).some((f) => sameWord(w, f) || sameWord(f, w) || isTranslation(w, f)));
  const keys = new Set(names.filter((n) => !n.exact && !n.key.includes('/') && isSame(n.form)).map((n) => n.key));
  if (keys.size !== 1 || keys.has(toKey(subject))) return change;
  const [key] = keys;
  const target = [key, ...rest].join('/');
  const [there, more] = change.when.length ? [] : entries.filter((e) => !e.when && (e.key === toKey(target) || (e.key === key && e.kind === change.kind)));
  if (!there || more) return { ...change, target };
  return { ...change, verb: 'update', target: `#${there.lineage}`, certainty: change.certainty === 'tentative' ? 'tentative' : null };
}

const NUMBER = /\d|\b(?:doi|doua|trei|patru|cinci|sase|sapte|opt|zece|two|three|four|five|six|seven|eight|nine|ten)\b/;

/**
 * The statements a draft stands for, as text. A draft that the parser would not read back as the very same
 * statements is refused: it has a value that is not valid, or one that would change the meaning of the text.
 *
 * @param {{ changes: object[], questions: string[] }} draft  JSON of DRAFT_SCHEMA.
 * @param {{ today: string, text?: string, entries?: import('./types.js').Entry[], names?: { form: string, key: string, exact: boolean }[], lang?: import('./words.js').Lang }} opts
 *   `text`: what the admin wrote. `entries`: what the model was shown, in full: a change says the complete new value.
 *   `names`: what subjects are called. `lang`: that of the questions which are not the model's own.
 * @returns {{ source: string, own: string, questions: string[] } | undefined}  `source` is empty when there is no change.
 *   `own`: the same without what the entries say already, which is all of it that the model may see again.
 */
export function draftToSource(draft, { today, text = '', entries = [], names = [], lang }) {
  try {
    const changes = merged(draft.changes).map((change) => ({ ...change, target: asWritten(change.target, text) }));
    const opsOver = (known) => changes.map((change) => toOp(underSaved(change, known, names), known, today));
    const ops = opsOver(entries);
    const source = ops.map(formatOp).join('\n\n');
    const read = parseStatements(source, { today });
    const same = isDeepStrictEqual(read.ops.map(({ line: _, ...op }) => some(op)), ops.map(some));
    // The model is not shown the old text, so what is no longer true can stay in it: "until 22:00" before "until 23:00".
    const stays = ops.filter(({ target, fields: { text: is } }, n) => {
      const was = entries.find((e) => e.lineage === target.lineage)?.text;
      const added = was && is?.startsWith(`${was}\n`) ? is.slice(was.length) : '';
      return added && (changes[n].replaces || ([was, added].every((t) => NUMBER.test(fold(t))) && !dayIn(added, today)));
    });
    const questions = [...draft.questions.map(line).filter(Boolean), ...stays.map((op) => sayIn(lang)(`Is the old text of #${op.target.lineage} still true? It stays before the new one.`, `Textul vechi de la #${op.target.lineage} mai e valabil? Rămâne înaintea celui nou.`))];
    const seen = entries.map(({ lineage, key, kind, when }) => ({ lineage, key, kind, when })); // what the model was shown of them
    return !read.errors.length && same ? { source, own: opsOver(seen).map(formatOp).join('\n\n'), questions } : undefined;
  } catch {
    return undefined; // not the shape that was asked for, or a date that is none
  }
}

/**
 * Questions about the changes that may have found the wrong entry or the wrong day, or that add what is saved
 * already. "The meeting moves" can be any of two meetings, and the model often picks one instead of asking, so the
 * names in the message are checked here.
 *
 * @param {string} text  What the admin wrote.
 * @param {string} source  The statements it became.
 * @param {{ today: string, entries: import('./types.js').Entry[], names: { form: string, key: string, exact: boolean }[], calendar: import('./types.js').Calendar, labelOf: (key: string) => string, lang?: import('./words.js').Lang }} known
 * @returns {string[]}
 */
export function unclearTargets(text, source, { today, entries, names, calendar, labelOf, lang = 'en' }) {
  const say = sayIn(lang);
  const cal = { ...calendar, today, lang };
  const ops = parseStatements(source, { today }).ops;
  const opOf = (e) => ops.find((op) => !['add', 'link', 'alias'].includes(op.verb) && (op.target.lineage ? op.target.lineage === e.lineage : op.target.key === e.key));
  const changed = entries.filter(opOf);
  const isOver = (e) => isPast(e, cal);
  const called = (e) => `${labelOf(e.key)} (#${e.lineage})`;
  const { text: read, about, kinds, hint, time, others: words } = readQuestion(text, { today, names, ...thingsIn(entries) });
  const isThen = (e) => !!time && !!e.when?.some((s) => isIn(s, time, e, calendar) || (time.later && isIn(s, time.later, e, calendar)));

  const says = (e, word) => wordsOf([e.text, e.note, e.where, ...(e.urls ?? []).map((u) => u.label)].join(' ')).some((w) => means(word, w) || sameWord(w, word));
  /** Whether anything in the message leads to the entry: a name, or a word it says. Its day alone can be that of others. */
  const isCalled = (e) => isAbout(e, about) || [hint, ...kinds.map((k) => k.name)].some((name) => name && isKind(e, { name }));
  // The "room" of the new place is a word of the old one too.
  const isMentioned = (e) => isCalled(e) || words.some(({ word }) => says(e, word) && !wordsOf(opOf(e).fields.where).some((w) => sameWord(w, word)));
  const isOther = entries.some((e) => !changed.includes(e) && !isOver(e) && isCalled(e));

  // The model is not shown what an entry says, so it can add a rule about gloves although the one about the laboratory has it.
  const known = ops.filter((op) => op.verb === 'add' && !op.fields.when).flatMap((op) => {
    const [subject, thing] = op.target.key.split('/');
    const isUnnamed = !about.length && !kinds.length;
    const there = entries.filter((e) => !isOver(e) && e.key !== op.target.key && ((thing && e.key === subject && e.kind === op.fields.kind) || (isUnnamed && subject.split('-').every((word) => says(e, word)))));
    const beside = there.slice(0, 3).map(called).join(', ');
    return there.length ? [say(`Should this be something new beside ${beside}? It says something about the same.`, `Să fie ceva nou, pe lângă ${beside}? Acolo scrie ceva despre același lucru.`)] : [];
  });

  // A question finds an entry by its name, and the model sometimes translates it: "seară de tricotat" for a knitting evening.
  const translated = ops.filter((op) => op.verb === 'add').flatMap(({ target }) => {
    const own = wordsOf(target.key).filter((w) => !isSmall(w) && !/\d/.test(w) && !KINDS.some(({ en }) => means(w, en[0])));
    const { about: found } = readQuestion(text, { today, names: own.map((w) => ({ form: w, key: w, exact: false })), things: [], groups: new Set() });
    const name = target.name ?? target.key;
    return own.length && !found.length ? [say(`Is "${name}" the right name? Your message does not say it, and a question finds the entry by its name.`, `E bun numele "${name}"? Nu apare în mesajul tău, iar o întrebare găsește informația după nume.`)] : [];
  });

  // The same with a place: "curte" for the courtyard, or Room 6 for Room 8. A message without digits can say the number in words.
  const isWritten = (word) => (word.length < 3 && !(/\d/.test(word) && /\d/.test(text))) || wordsOf(read).some((w) => sameWord(w, word) || sameWord(word, w) || isSlip(w, word) || (w.length > 2 && word.startsWith(w)));
  const places = ops.map((op) => op.fields.where).filter((where) => where && !wordsOf(where).every(isWritten)).map((where) => say(`Is the place "${where}"? Your message does not say so.`, `Locul e "${where}"? Mesajul tău nu spune asta.`));

  const again = ops.filter((op) => op.verb === 'add').flatMap((op) => entries.filter((e) => e.key === op.target.key && !isOver(e)).slice(0, 1).map((e) => say(`There is already ${called(e)}. Is this another one?`, `Există deja ${called(e)}. Vrei să adaugi încă ceva cu același nume?`)));

  // The model can copy a day wrongly or make one up, which looks right in the preview.
  const times = ops.flatMap((op) => op.fields.when ?? []);
  const dates = [...ops.map((op) => op.fields.until), ...times.flatMap((s) => [s.date, s.dateTo])].filter(Boolean);
  const noHours = text.replace(/\d{1,2}:\d\d/g, ''); // the 15 of "14:00-15:00" is no day
  const isDated = time?.from && time.to < addDays(time.from, 27) && hasNumber(noHours, time.from.slice(8)); // a whole month names no day
  const isDay = isDated && time.from === time.to;
  const isTold = isDay && ops.some((op) => hasNumber(`${op.fields.text} ${op.fields.note}`, time.from.slice(8)));
  const isLost = isDay && !isTold && dates.length > 0 && !dates.includes(time.from) && !dates.includes(time.later?.from) && !changed.some(isThen);
  const isKnown = (t) => hasNumber(noHours, String(t).slice(-2)) || changed.some((e) => e.when?.some((s) => [s.date, s.dateTo, s.weekFrom, s.weekTo].includes(t)));
  const named = daysIn(read);
  const isNewDay = ({ weekday: n }) => n && !named.includes(String(n - 1)) && !wordsOf(read).some((w) => WEEKDAYS.get(w) === n) && !changed.some((e) => e.when?.some((s) => s.weekday === n));
  const hasMadeUp = ({ fields: { until, when = [] } }) => {
    const days = [until, ...when.flatMap((s) => [s.date, s.dateTo, s.weekFrom])].filter(Boolean);
    return (days.length > 0 && !days.some(isKnown)) || (when.length > 0 && when.length < 5 && when.every(isNewDay)); // "every morning" is five days or more
  };
  // "Weekly" does not say on which day, and "Ma și J" does. The D of "Sala D" is no day.
  const isWeekly = times.length > 0 && times.every((s) => s.weekday);
  const isTime = (w) => TIME_WORDS.some((t) => w.startsWith(t)) && !(isWeekly && /^(?:sapt|week(?!end))/.test(w));
  const isShort = /(?<![\p{L}\d])(?:L|Ma|Mi|J|V|S|D|M|Tu|W|Th|F)(?![\p{L}\d])/u.test(ops.reduce((rest, op) => rest.replace(op.fields.where || '', ''), text));
  const isMadeUp = !time && !isShort && ops.some(hasMadeUp) && !wordsOf(read).some(isTime);
  const isOtherDay = named.length === 1 && times.filter(isNewDay).length === 1; // one weekday in the message, and another one in the change
  // In a message with a date every day has to be there: as a number, by its name or as "tomorrow".
  const isSoon = /\b(?:azi|astazi|diseara|maine|poimaine|today|tonight|tomorrow|tmrw?)\b/.test(read);
  const date = isDated && dates.find((d) => !isKnown(d) && !named.includes(String(weekdayOf(d) - 1)) && !(isSoon && d <= addDays(today, 2)));
  // The same for a week, "week 13", "săptămânile 13-14" or "the 13th week". "The week of 11-17 January" says its days.
  const isWeek = /\b(?:sapt\w*\.?|weeks?) (?:a )?\d|\b\d{1,2}(?:-a|st|nd|rd|th) (?:sapt|week)/.test(read);
  const isNewWeek = (n) => n && !isKnown(n) && !hasNumber(text, weekDates(n, calendar.weeks)?.from.slice(8));
  const week = isWeek && times.find((s) => isNewWeek(s.weekFrom) || isNewWeek(s.weekTo));
  const other = date ? { type: 'at', date } : week;
  const wrongDay = [
    isLost && say(`Is the date right? Your message names ${dayText(time.from, cal)}.`, `Data e bună? Mesajul tău spune ${dayText(time.from, cal)}.`),
    isOtherDay && say(`Is the day right? Your message names ${WORDS.en.days[named]}.`, `Ziua e bună? Mesajul tău spune ${WORDS.ro.days[named]}.`),
    other && say(`Is ${slotText(other, cal)} right? Your message does not name it.`, `E corect ${slotText(other, cal)}? Mesajul tău nu spune asta.`),
    isMadeUp && say('Which day is it? Your message does not name one.', 'În ce zi? Mesajul tău nu spune niciuna.'),
  ].filter(Boolean).slice(0, 1);

  // A message about Wednesday can take away the time on Monday, because the model leaves it out.
  const dayOfSlot = (s) => s.weekday ?? s.date ?? s.weekFrom;
  const isNamed = (s) => s.groups?.some((g) => text.includes(g)) || (s.weekday ? daysIn(text).includes(String(s.weekday - 1)) : hasNumber(text, String(dayOfSlot(s)).slice(-2)));
  const dropped = changed.flatMap((e) => {
    const is = opOf(e).fields.when;
    const left = is && !/\b(?:only|doar|numai)\b/.test(read) ? (e.when ?? []).filter((s) => !is.some((t) => dayOfSlot(t) === dayOfSlot(s)) && !isNamed(s)) : [];
    const off = left.map((s) => slotText(s, cal)).join(', ');
    return left.length && left.length < e.when.length ? [say(`Should ${called(e)} no longer be ${off}? Your message does not say so.`, `${called(e)} să nu mai fie ${off}? Mesajul tău nu spune asta.`)] : [];
  });

  // A new text can leave out an address of the old one, which the model does not see. A new address can stand for an old one.
  const lost = changed.flatMap((e) => {
    const { text: is, urls } = opOf(e).fields;
    const [was, now] = [e.text, is].map((t) => t?.match(ADDRESS) ?? []);
    const gone = is && !urls ? was.filter((a) => !now.includes(a)) : [];
    return gone.length > now.filter((a) => !was.includes(a)).length
      ? [say(`Should ${gone.join(', ')} go from ${called(e)}? The new text does not have it.`, `Să dispară ${gone.join(', ')} de la ${called(e)}? Textul nou nu ${gone[1] ? 'le' : 'o'} mai are.`)]
      : [];
  });

  // "New: ..." says that nothing saved is meant, and "#4" says which entry is.
  const notNew = /^\s*(?:new|nou[aă]?)\s*[:,]/i.test(text) && !ops.some((op) => op.verb === 'add') ? changed.map((e) => say(`Should this change ${called(e)}? Your message says that it is new.`, `Să schimb ${called(e)}? Mesajul tău spune că e ceva nou.`)) : [];
  const numbers = [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
  const numbered = numbers.map((n) => `#${n}`).join(', ');

  return [...known, ...again, ...translated, ...places, ...wrongDay, ...dropped, ...lost, ...notNew, ...changed.flatMap((entry) => {
    if (numbers.includes(entry.lineage) || notNew.length) return [];
    if (numbers.length) return [say(`Is this about ${called(entry)}? Your message names ${numbered}.`, `E vorba de ${called(entry)}? Mesajul tău spune ${numbered}.`)];
    const said = kinds.filter((k) => isKind(entry, { name: k.name }));
    // The date in the message can be the one the entry has, as in "the concert on the 8th", or the new one.
    const isDated = isThen(entry) && !opOf(entry).fields.when?.some((s) => s.date === time.from);
    // With only the subject named, it can be everything of the same sort there.
    const subjects = said.length ? about : about.filter((k) => isAbout(entry, [k]));
    const isMeant = (e) => (said.length ? said.some((k) => isKind(e, k)) && (!about.length || isAbout(e, about)) : e.kind === entry.kind && isAbout(e, subjects));
    const fits = (e) => isMeant(e) && (!isDated || isThen(e));
    const others = entries.filter((e) => !changed.includes(e) && !isOver(e) && fits(e));
    const also = others.slice(0, 3).map(called).join(', ');
    if (others.length) return [say(`There is also ${also}. Did you mean ${called(entry)}?`, `Mai există ${also}. Te referi la ${called(entry)}?`)];
    // A name that is not a usual word can stand in the message in the other language.
    return isMentioned(entry) || !(isOther || wordsOf(entry.key.split('/').at(-1)).every(isUsual)) ? [] : [say(`Is this about ${called(entry)}? Your message does not name it.`, `E vorba de ${called(entry)}? Mesajul tău nu îi spune numele.`)];
  })];
}

const VERB_LINE = /^(?:add|update|move|fix|cancel|retire|link|alias)\s+(\S.*)$/i;
const FIELD = /^\*?(?:kind|when|where|for|certainty|until|points|text|note|url|to|was)\*?\s*:/im;
const ANY_FIELD = /^\*?\p{L}+\*?\s*:/mu; // also a misspelled one

/** Whether a message that is not written as statements was meant so: it starts with a verb, or has a number or a field of an entry. */
export const isLikeStatement = (text) => /^\s*(?:add|update|move|fix|cancel|retire|link|alias|delete|remove)\b|#\d/i.test(text) || FIELD.test(text);

/** Whether words give an entry the way the form does: "#12", "atlas/meeting", "Team leaders/meeting". An address or a date is none. */
const isKeyIn = (words) => !isSmall(fold(words[0] ?? '')) && /(?:^|\s)(?:#\d+$|\p{L}[^\s/.:]*\/\p{L})/u.test(words.join(' '));

/** Whether a word is a verb of the form, or one with a letter left out, typed twice or out of order: "ad", "upadte", "cancell". Not "movie". */
function isNearVerb(word) {
  const sorted = (w) => [...w].sort().join('');
  const isLeftOut = (verb) => [...verb].some((_, n) => verb.slice(0, n) + verb.slice(n + 1) === word);
  const isTwice = (verb) => [...verb].some((letter, n) => verb.slice(0, n) + letter + verb.slice(n) === word);
  return VERBS.has(word) || (!isSmall(word) && ['add', 'update', 'move', 'fix', 'cancel', 'retire'].some((verb) => word[0] === verb[0] && (sorted(word) === sorted(verb) || isLeftOut(verb) || isTwice(verb))));
}

/** Whether the line over some fields is the first one of the form with a slip in it: "ad atlas/invoice", "add: invoice", "atlas/invoice", "change #12". */
function isNearlyVerbLine(line) {
  const words = line.replace(/^(\p{L}+)\s*:\s*/u, '$1 ').split(/\s+/);
  const [verb, ...target] = words;
  return isNearVerb(fold(verb)) ? target.length === 1 || isKeyIn(target) : words.length <= 2 && isKeyIn(words.slice(-1)) && !isSmall(fold(verb));
}

/**
 * Whether the admin wrote statements and not a sentence: the first line is a verb with one word after it, or a
 * verb line with fields under it. "cancel atlas/meeting" is a statement, "cancel the atlas meeting" is not. The two
 * verbs that need no field can also have a name as answers show it, "cancel Atlas: meeting", or any name that is saved.
 * With a slip in it, the form is still the form: it is explained, and goes to no language model.
 *
 * @param {string} text
 * @param {ReturnType<import('../store/kb.js').createKb>} [kb]
 */
export function isStatement(text, kb) {
  const [first, ...lines] = text.trim().split(/\r\n?|\n/);
  const rest = lines.join('\n');
  const target = VERB_LINE.exec(first.trim())?.[1].trim();
  if (!target) return FIELD.test(rest) && isNearlyVerbLine(first.trim());
  if (!/\s/.test(target) || FIELD.test(rest) || (ANY_FIELD.test(rest) && isKeyIn(target.split(/\s+/)))) return true;
  if (!/^(?:cancel|retire)\s/i.test(first.trim())) return false;
  return /^\S+: \S+$/.test(target) || (!!kb && kb.heads({ keys: [canonicalKey(keyTarget(target)?.key ?? '', kb)] }).length > 0);
}

/**
 * What was written after `save`, without what comes along when it is copied. A change that was shown to be corrected comes
 * back inside its block, which starts with the command, or with the block around it. What is copied from the history has
 * the invisible characters that `esc` put there.
 */
export function statementsOf(typed) {
  const rest = typed.replaceAll('\u200b', '');
  return (/```([\s\S]+?)```/.exec(rest)?.[1] ?? rest).replace(/^\s*jarvis\s+save\b/i, '').replace(/```\s*$/, '').trim();
}

/** A text without the names of fields at the start of its lines. They are English in every language. */
export const withoutFields = (text) => text.replace(new RegExp(FIELD, 'gim'), '');

/** What an admin wrote in their own words in statements: the names, the places and the texts. */
export const wordsIn = (statements) => splitStatements(statements).flatMap(({ target, fields }) => [target, ...fields.filter((f) => ['where', 'text', 'note'].includes(f.name)).flatMap((f) => f.lines)]).join(' ');
