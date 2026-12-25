import { b, bullet, code, esc, i, mono, page } from '../core/format.js';
import { nextWeekly } from './answer.js';
import { addDays, dayOf, weekDates, weekdayOf } from './calendar.js';
import { kindOf } from './edit.js';
import { fold } from './fold.js';
import { labelFor } from './label.js';
import { formatDate, formatSlot } from './when.js';
import { sayIn, WORDS } from './words.js';

/**
 * Text for the knowledge base, in the language of the reader. What an admin wrote goes through `esc`.
 *
 * @typedef {import('./types.js').Calendar & { today: string, lang?: import('./words.js').Lang }} Cal
 *   `lang` is English unless it is given.
 */

const EXCERPT = 300; // characters of one value in a text that has many
const SHORT = 80; // characters of a text that only says which entry it is
const NAMED = 5; // changes named after a save or an undo
const LONG = 10; // changes that a preview shows in full

/** Text for a monospace block, where only the backtick is markup. What else `esc` adds would end up in the copy. */
export const copyable = (text) => esc(text).replace(/([*_~])\u200b/g, '$1');

/** A long value in part: its start, or what is around `at`, the place where it was changed. */
export function excerpt(text, at = 0, size = EXCERPT) {
  if (text.length <= size) return text;
  const from = at < size / 2 ? 0 : at - size / 4;
  const part = text.slice(from, from + size);
  return `${from ? '[...] ' : ''}${from + size < text.length ? `${part.replace(/\s+\S*$/, '')} [...]` : part}`;
}

/** A number with what it counts, in Romanian: "1 salvare", "2 salvări", "20 de salvări". */
export const countRo = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${n % 100 > 0 && n % 100 < 20 ? '' : 'de '}${many}`);

/** How many are left out of a list. */
export const moreText = (n, lang) => i(sayIn(lang)(`and ${n} more`, `și încă ${n}`));

/** The lines after the first one are indented, so that they stay under it. */
const indented = (text) => text.replaceAll('\n', '\n   ');

const ended = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
/** Several things about one entry, each as a sentence but the last, which the caller ends. */
const inOne = (parts) => parts.map((part, n) => (n < parts.length - 1 ? ended(part) : part)).join(' ');
export const sentence = (text) => ended(`${text.charAt(0).toUpperCase()}${text.slice(1)}`);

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
  const hours = !slot.start ? '' : slot.end ? `, ${slot.start}-${slot.end}` : `${w.at}${slot.start}`;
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

// The fields in the order they are shown, under the names the fixed form gives them.
const FIELD_NAMES = { when: 'when', where: 'where', groups: 'for', kind: 'kind', certainty: 'certainty', until: 'until', points: 'points', text: 'text', note: 'note', urls: 'url' };

// What a reader calls those that the answers have no word for.
const LABELS = { kind: ['Kind', 'Fel'], certainty: ['State', 'Stare'], until: ['Shown until', 'Apare până pe'], text: ['Text', 'Text'], note: ['Note', 'Notă'], urls: ['Link', 'Link'] };
const KINDS_RO = { event: 'eveniment', deadline: 'termen', rule: 'regulă', link: 'link', info: 'informație' };

/** What a reader calls a field of an entry. */
const nameOfField = (field, { kind }, { lang = 'en' }) =>
  LABELS[field] ? sayIn(lang)(...LABELS[field]) : WORDS[lang][field === 'when' && kind === 'deadline' ? 'due' : FIELD_NAMES[field]];

/** The value of one field as a reader sees it. */
export function fieldText(field, value, cal) {
  const w = WORDS[cal.lang ?? 'en'];
  const past = (s) => (s.type === 'at' && cal.now && (s.dateTo ?? s.date) < cal.now ? ` (${w.past})` : '');
  if (field === 'when') return value.map((s) => `${slotText(s, cal)}${past(s)}`).join('; ');
  if (field === 'groups') return `${w.group[value.length > 1 ? 1 : 0]} ${value.join(', ')}`;
  if (field === 'kind') return cal.lang === 'ro' ? KINDS_RO[value] : value;
  if (field === 'certainty') return value === 'tentative' ? sayIn(cal.lang)('not confirmed', 'neconfirmat') : sayIn(cal.lang)('confirmed', 'confirmat');
  if (field === 'until') return dayText(value, cal);
  if (field === 'urls') return value.map((u) => (u.label ? `${esc(u.label)}: ${u.url}` : u.url)).join('; ');
  return indented(esc(String(value))); // or a line of the text would look like a field
}

/** The value of one field the way it is typed. */
function typedText(field, value) {
  if (field === 'when') return value.map(formatSlot).join('; when: ');
  if (field === 'groups') return value.join(', ');
  if (field === 'until') return formatDate(value);
  if (field === 'urls') return value.map((u) => (u.label ? `${esc(u.label)} = ${u.url}` : u.url)).join('; url: ');
  return indented(esc(String(value)));
}

/** The kind an entry has when nobody says one. */
const usualKind = (entry) => kindOf({ ...entry, kind: undefined });

/** Whether a reader knows a field without being told: "Due" says that it is a deadline. What is cancelled needs no state. */
const goesWithoutSaying = (field, e) =>
  (field === 'certainty' && (e.certainty === 'confirmed' || e.status === 'cancelled')) || (field === 'kind' && (e.kind === usualKind(e) || (e.kind === 'deadline' && !!e.when)));

/** A text on one line, only as long as it takes to recognize it. */
const inShort = (text) => esc(excerpt(text.replace(/\s+/g, ' '), 0, SHORT));

/** What tells one entry from another: its time, or else its text or its links. */
const gist = (e, cal) => (e.when ? fieldText('when', e.when, cal) : e.text ? inShort(e.text) : fieldText('urls', e.urls ?? [], cal));
/** The same with the place. */
export const gistText = (e, cal) => `${gist(e, cal)}${e.when && e.where ? `, ${esc(e.where)}` : ''}`;

// How each change is called: over it, in a line about it, and as what the bot did.
/** @type {Record<string, { title: import('./words.js').Said, done: import('./words.js').Said, did?: import('./words.js').Said }>} */
export const CHANGES = {
  add: { title: ['New', 'Nou'], done: ['added', 'adăugare'], did: ['I added', 'am adăugat'] },
  update: { title: ['Change', 'Schimbare'], done: ['changed', 'schimbare'], did: ['I changed', 'am schimbat'] },
  move: { title: ['Move', 'Mutare'], done: ['moved', 'mutare'], did: ['I moved', 'am mutat'] },
  fix: { title: ['Correction', 'Corectare'], done: ['corrected', 'corectare'], did: ['I corrected', 'am corectat'] },
  cancel: { title: ['Cancel', 'Anulare'], done: ['cancelled', 'anulare'], did: ['I cancelled', 'am anulat'] },
  retire: { title: ['Remove from the answers', 'Scoatere din răspunsuri'], done: ['removed from the answers', 'scoatere din răspunsuri'] },
  undo: { title: ['Taken back', 'Salvare retrasă'], done: ['taken back', 'salvare retrasă'] },
};

// What a change does to an entry besides its fields, by the status it had and the one it gets. A new time puts back
// what was cancelled; the rest is done by an undo.
const STATUS = {
  'cancelled cancelled': ['it stays marked as cancelled', 'rămâne cu mențiunea ANULAT'],
  'cancelled active': ['it is no longer marked as cancelled', 'nu mai are mențiunea ANULAT'],
  'active cancelled': ['it is marked as cancelled again', 'are din nou mențiunea ANULAT'],
  'active retired': ['it is gone, because it was new', 'a dispărut, pentru că era ceva nou'],
  'retired active': ['it is back in the answers', 'apare din nou în răspunsuri'],
  'retired cancelled': ['it is back in the answers, marked as cancelled', 'apare din nou în răspunsuri, cu mențiunea ANULAT'],
};

/** The numbered weeks in one line. */
export function calendarText({ weeks, breaks }, cal) {
  const say = sayIn(cal.lang);
  if (!weeks.length) return say('not numbered', 'fără numere');
  const last = weeks.at(-1);
  const [first, start] = [weeks[0], last].map((x) => dayText(x.monday, cal));
  const free = breaks.map((x) => rangeText(x.from, x.to, cal)).join(', ');
  return say(
    `week 1 starts on ${first}, week ${last.n} on ${start}; ${free ? `breaks: ${free}` : 'no breaks'}`,
    `săptămâna 1 începe pe ${first}, săptămâna ${last.n} pe ${start}; ${free ? `pauze: ${free}` : 'fără pauze'}`,
  );
}

/** One more name of a subject, or what it is connected with; also when an undo takes it away. */
function namingText({ verb, key, to, gone }, cal, labelOf) {
  const say = sayIn(cal.lang);
  const said = verb === 'alias'
    ? gone ? say('is no longer called', 'nu se mai numește') : say('is also called', 'se mai numește')
    : gone ? say('is no longer connected with', 'nu mai are legătură cu') : say('is connected with', 'are legătură cu');
  const names = to.map((x) => esc(verb === 'alias' ? x : labelOf(x))).join(', ');
  return `${b(esc(labelOf(key)))} ${said}: ${cal.done ? excerpt(names) : names}`;
}

/** The next day on which an entry takes place, when it is known. */
function nextDay({ when, until }, { now, weeks, breaks }) {
  const days = when.map((s) => (s.type === 'weekly' ? nextWeekly(s, now, until ?? addDays(now, 365), breaks) : (s.date ?? weekDates(s.weekFrom, weeks)?.from)));
  return days.filter((day) => day >= now).sort()[0];
}

/** How to change one day of something that takes place more often, instead of all of it. */
function oneDayText({ lineage }, day, note, cal) {
  const say = sayIn(cal.lang);
  if (cal.isDrafted) return say(`If you mean one day only, send ${code(`jarvis no, only on ${day}`)}.`, `Dacă e vorba de o singură zi, trimite ${code(`jarvis nu, doar pe ${day}`)}.`);
  const update = code(`jarvis save update #${lineage}`);
  return say(`To change one day only, send ${code('jarvis no')}, then ${update} and under it ${code(`note: ${note}`)}.`, `Ca să schimbi o singură zi, trimite ${code('jarvis nu')}, apoi ${update} și sub el ${code(`note: ${note}`)}.`);
}

/** What a preview adds under a change that takes something away: people cancel all of it when they mean one day. */
function goingText({ verb, before }, cal) {
  const say = sayIn(cal.lang);
  if (verb === 'retire') return i(say('No answer shows it any more.', 'Nu mai apare în niciun răspuns.'));
  const isOften = before.status === 'active' && (before.when?.length > 1 || before.when?.[0].type === 'weekly');
  const next = isOften && nextDay(before, cal);
  if (!next) return i(say('It stays in the answers, marked as cancelled.', 'Rămâne în răspunsuri, cu mențiunea ANULAT.'));
  const day = dayText(next, { ...cal, today: next });
  return `${say('This cancels all its days, for good.', 'Asta anulează toate zilele, definitiv.')} ${oneDayText(before, day, say(`not on ${day}`, `nu pe ${day}`), cal)}`;
}

/** What a preview adds under a time that its author may not have meant so. @returns {string[]} */
function timeRemarks({ verb, key, before, after, status, near, label }, cal, labelOf) {
  const say = sayIn(cal.lang);
  const out = [];
  const isSame = JSON.stringify(before?.when) === JSON.stringify(after.when);
  if (near) {
    const inside = `add ${near}/${key.slice(near.length + 1)}`;
    out.push(say(
      `${esc(label)} is not under ${b(esc(labelOf(near)))}, which is there already. To put it there, begin with ${code(inside)}.`,
      `${esc(label)} nu e la ${b(esc(labelOf(near)))}, care există deja. Ca să fie acolo, începe cu ${code(inside)}.`,
    ));
  }
  const hasPassed = cal.now && after.when?.every((s) => s.type === 'at' && (s.dateTo ?? s.date) < cal.now);
  // No answer shows an entry after the day in `until`, and some write the last day to register there.
  if (after.until && !(isSame && before?.until === after.until)) {
    const last = dayText(after.until, cal);
    const lastOf = (s) => s.dateTo ?? s.date ?? weekDates(s.weekTo, cal.weeks)?.from; // "week 14, until Friday" is the whole week
    if (after.until < cal.now) {
      if (!hasPassed) out.push(say(`${last} has passed, so no answer shows this. If you mean another year, write it too.`, `${last} a trecut, așa că nu apare în niciun răspuns. Dacă te gândești la alt an, scrie-l și pe el.`));
    } else if (status !== 'cancelled' && after.when?.some((s) => lastOf(s) > after.until)) {
      if (after.kind === 'deadline') out.push(say(`No answer shows this after ${last}, although it is due later.`, `După ${last} nu mai apare în niciun răspuns, deși termenul e mai târziu.`));
      else out.push(say(
        `No answer shows this after ${last}, although it takes place later. Save the last day to register as a deadline of its own.`,
        `După ${last} nu mai apare în niciun răspuns, deși are loc mai târziu. Ultima zi de înscriere se salvează separat, ca termen.`,
      ));
    }
  }
  if (!after.when || isSame) return out;
  const [first] = after.when;
  if (before?.when?.some((s) => s.type === 'weekly') && !after.when.some((s) => s.type === 'weekly') && first.date) {
    const day = dayText(first.date, { ...cal, today: first.date });
    const time = slotText({ ...first, groups: undefined }, { ...cal, today: first.date });
    out.push(`${say('This takes the place of all its days.', 'Asta înlocuiește toate zilele.')} ${oneDayText(before, day, say(`this time on ${time}`, `de data asta ${time}`), cal)}`);
  }
  // A time for one group alone takes away those of the others.
  const left = (before?.when ?? []).filter((s) => s.groups && after.when.every((t) => t.groups && !t.groups.some((g) => s.groups.includes(g))));
  if (left.length) {
    const lines = left.map((s) => code(`when: ${formatSlot(s)}`)).join(', ');
    const groups = [...new Set(left.flatMap((s) => s.groups))];
    const who = say(['Group', 'Groups'], ['Grupa', 'Grupele'])[groups.length > 1 ? 1 : 0];
    out.push(say(
      `${who} ${groups.join(', ')} ${groups.length > 1 ? 'have' : 'has'} no time any more. To keep the old one, write it too: ${lines}.`,
      `${who} ${groups.join(', ')} ${groups.length > 1 ? 'rămân' : 'rămâne'} fără oră. Ca să o păstrezi pe cea veche, scrie-o și pe ea: ${lines}.`,
    ));
  }
  if (hasPassed) {
    const [year, month, day] = first.date.split('-');
    out.push(say(`That day has passed. If you mean another year, write it too, such as ${code(`${day}.${month}.${Number(year) + 1}`)}.`, `Ziua aceea a trecut. Dacă te gândești la alt an, scrie-l și pe el, de exemplu ${code(`${day}.${month}.${Number(year) + 1}`)}.`));
  }
  const isDue = after.points !== undefined || after.when.some((s) => s.start === '23:59' || s.end === '23:59');
  if (verb === 'add' && isDue && after.kind === 'event') out.push(say(`This is not among the deadlines. If it is one, add ${code('kind: deadline')}.`, `Asta nu apare la termene. Dacă e un termen, adaugă ${code('kind: deadline')}.`));
  return out;
}

/**
 * One step, with a field on each line. For its author it is a plan, in full, because that is what is confirmed. When the
 * plan is long (`cal.isLong`), what it takes out of the answers has one line, so that it can be read to the end. With
 * `cal.done` it is told to somebody else afterwards: long values are cut, and what is gone is shown the way it was.
 */
function stepText(step, cal, labelOf) {
  const say = sayIn(cal.lang);
  const short = (text, at) => (cal.done ? excerpt(text, at) : text);
  const was = (text) => i(`(${say('was', 'înainte')}: ${text.replace(/\n\s*/g, ' ')})`); // italics end with the line
  if (step.verb === 'weeks') {
    const week = (e, calendar) => short(e.when.map((s) => slotText(s, { ...cal, ...calendar })).join('; '));
    const moved = step.moved.map((e) => `- ${b(esc(labelOf(e.key)))} (#${e.lineage}): ${week(e, step.after)} ${was(week(e, step.before))}`);
    if (step.hidden) moved.push(moreText(step.hidden, cal.lang));
    const is = step.after.weeks.length ? `${say('Number the weeks', 'Numerotarea săptămânilor')}: ${short(calendarText(step.after, cal))}` : say('The weeks have no numbers any more', 'Săptămânile nu mai au numere');
    const old = step.before.weeks.length || cal.done ? ` ${was(short(calendarText(step.before, cal)))}` : '';
    return [`${is}${old}`, ...(moved.length ? [say('These move with them:', 'Odată cu ele se mută:'), ...moved] : [])].join('\n');
  }
  if (step.verb === 'alias' || step.verb === 'link') return namingText(step, cal, labelOf);

  const { verb, before, after, status } = step;
  const number = (before ?? after).lineage;
  const out = [`${say(...CHANGES[verb].title)}: ${b(esc(step.label ?? labelOf(step.key)))}${number ? ` (#${number})` : ''}`];
  if (cal.isLong && verb === 'retire') return `${out[0]}: ${gistText(before, cal)}`;
  // What is new, goes or comes back is shown whole, and of any other change only what is different.
  const isWhole = ['add', 'cancel', 'retire'].includes(verb) || (verb === 'undo' && status !== before.status);
  for (const f of Object.keys(FIELD_NAMES)) {
    const [old, is] = [before, after].map((e) => (e?.[f] === undefined ? '' : fieldText(f, e[f], cal)));
    const name = nameOfField(f, after, cal);
    if (old && old !== is) {
      let at = 0;
      while (at < old.length && old[at] === is[at]) at++;
      out.push(`${name}: ${short(is, at) || say('removed', 'se scoate')} ${was(short(old, at))}`);
    } else if (is && (isWhole ? !goesWithoutSaying(f, { ...after, status }) : !old)) out.push(`${name}: ${short(is)}`);
  }
  const remark = (en, ro) => out.push(i(sentence(say(en, ro))));
  if (verb === 'add') {
    // A slip in the first part of the name would start a subject of its own.
    for (const { key, label } of step.near ? [] : step.created) if (!key.includes('/')) remark(`${esc(label)} is a new name: nothing else is saved under it`, `${esc(label)} e un nume nou: încă nu e salvat nimic cu el`);
    for (const e of step.similar) {
      const there = `${b(esc(labelOf(e.key)))} (#${e.lineage}): ${ended(gist(e, cal))}`;
      const [update, add] = [code(`update #${e.lineage}`), code('add')];
      out.push(say(`There is already ${there} This would be one more. To change that one, start with ${update} instead of ${add}.`, `Există deja ${there} Asta s-ar adăuga pe lângă ce există, cu același nume. Ca să schimbi ce există, începe cu ${update} în loc de ${add}.`));
    }
  } else if (verb === 'cancel' || verb === 'retire') {
    if (!cal.done) out.push(goingText(step, cal));
  } else {
    const state = STATUS[`${before.status} ${status}`];
    if (state) remark(...state);
    else if (out.length === 1) remark('nothing changes', 'nu se schimbă nimic');
    // A second day off comes with the first one beside it.
    const words = (text) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `; // "8 January" is not in "18 January"
    const isGone = before.note && after.note && !words(after.note).includes(words(before.note));
    if (!cal.done && isGone) remark('the old note goes away. To keep it, write both in one', 'nota veche dispare. Ca să o păstrezi, scrie-le pe amândouă într-una singură');
  }
  if (!cal.done && ['add', 'update', 'move', 'fix'].includes(verb)) out.push(...timeRemarks(step, cal, labelOf));
  return out.join('\n');
}

/** A function giving the label of a key, known to the base or not yet. */
export const labeller = (kb) => (key) => kb.node(key)?.label ?? labelFor(key);

/** Every date with its year, because the year may be the mistake. */
const withYears = (cal) => ({ ...cal, now: cal.today, today: '' });

/** A change that was saved, for somebody who has not seen it. */
export const changeText = (step, cal, labelOf) => indented(stepText(step, { ...withYears(cal), done: true }, labelOf));

/** What Jarvis is not sure about, over what it would save. @param {string[]} doubts */
export const doubtsText = (doubts, lang) => `${b(sayIn(lang)('Check this first:', 'Verifică întâi:'))}\n${bullet(doubts.map(esc))}`;

/** Said when a new message takes the place of a change that waited. */
export const droppedText = (lang) => i(sayIn(lang)('The change you had not confirmed is dropped.', 'Am renunțat la schimbarea pe care nu o confirmaseși.'));

/** Statements that can be copied, corrected and sent. */
export const toCorrect = (source, lang) => `${sayIn(lang)('To correct it, change what is wrong in these lines and send them:', 'Ca să corectezi, schimbă ce e greșit în rândurile acestea și trimite-le:')}\n${mono(copyable(`jarvis save\n${source}`))}`;

/** Said when an admin writes something else while a change waits, or they would take it as saved. */
export function waitingText({ steps, isDrafted }, { labelOf, lang }) {
  const say = sayIn(lang);
  const { key, label, verb } = steps[0];
  const name = verb === 'weeks' ? '' : b(esc(label ?? labelOf(key)));
  const what = steps.length > 1 ? say(`Your ${steps.length} changes are`, `Cele ${countRo(steps.length, 'schimbare', 'schimbări')} ale tale nu sunt`) : say(`Your change${name && ` to ${name}`} is`, `Schimbarea ta${name && ` la ${name}`} nu e`);
  const no = isDrafted ? say(`${code('jarvis no')} and what is wrong`, `${code('jarvis nu')} și ce e greșit`) : say(code('jarvis no'), code('jarvis nu'));
  return say(`${what} not saved yet: send ${code('jarvis yes')}, or ${no}.`, `${what} ${steps.length > 1 ? 'salvate' : 'salvată'} încă: trimite ${code('jarvis da')} sau ${no}.`);
}

/**
 * What will be saved, and how to save it.
 *
 * @param {{ steps: object[], replaces?: boolean, doubts?: string[] }} plan  `doubts`: only after plain words, the
 *   questions about them. They also ask about an entry with the same name.
 * @param {Cal} cal
 * @param {(key: string) => string} labelOf
 */
export function previewText({ steps, replaces, doubts }, cal, labelOf) {
  const say = sayIn(cal.lang);
  const [yes, no] = [say('jarvis yes', 'jarvis da'), say('jarvis no', 'jarvis nu')].map(code);
  const texts = steps.map((s) => stepText(doubts && s.similar ? { ...s, similar: [] } : s, { ...withYears(cal), isDrafted: !!doubts, isLong: steps.length > LONG }, labelOf));
  const last = doubts?.length
    ? say(
      `Nothing is saved yet. If this is right, send ${yes} within 15 minutes. If not, say what is wrong after ${no}, such as ${code('jarvis no, the workshop')}.`,
      `Încă nu am salvat nimic. Dacă e bine așa, trimite ${yes} în cel mult 15 minute. Dacă nu, spune ce e greșit după ${no}, de exemplu ${code('jarvis nu, atelierul')}.`,
    )
    : say(
      `Nothing is saved yet. Send ${yes} to save it (within 15 minutes), or ${no} ${doubts ? 'and what is wrong' : 'if it is wrong'}.`,
      `Încă nu am salvat nimic. Trimite ${yes} ca să salvez (în cel mult 15 minute) sau ${no} ${doubts ? 'și ce e greșit' : 'dacă nu e bine'}.`,
    );
  return [
    doubts?.length ? doubtsText(doubts, cal.lang) : '',
    texts.length > 1 ? texts.map((text, n) => `${n + 1}. ${indented(text)}`).join('\n') : texts[0],
    `${replaces ? `${droppedText(cal.lang)}\n` : ''}${last}`,
  ].filter(Boolean).join('\n\n');
}

/** The fields of an entry that are not as in `before`, each as "Name: value". The time and the place are told apart from them. */
function detailsOf(after, before, cal) {
  const say = sayIn(cal.lang);
  const isNew = (f) => JSON.stringify(after[f]) !== JSON.stringify(before[f]);
  const value = (f) => (after[f] === undefined ? say('removed', 's-a scos') : ['text', 'note'].includes(f) ? inShort(after[f]) : fieldText(f, after[f], cal));
  const names = Object.keys(FIELD_NAMES).filter((f) => isNew(f) && !(after[f] && ['when', 'where'].includes(f)));
  return names.map((f) => `${nameOfField(f, after, cal)}: ${value(f)}`);
}

/** What one step did. */
function didText({ verb, key, to, before, after }, cal, labelOf) {
  const say = sayIn(cal.lang);
  if (verb === 'weeks') return `${say('I numbered the weeks', 'am numerotat săptămânile')}: ${calendarText(after, cal)}`;
  const name = b(esc(labelOf(key)));
  if (verb === 'alias') return `${name} ${say('is now also called', 'se numește acum și')} ${to.map(esc).join(', ')}`;
  if (verb === 'link') return `${name} ${say('is now connected with', 'are acum legătură cu')} ${to.map((k) => b(esc(labelOf(k)))).join(', ')}`;
  // With its number, because something else can have the same name.
  if (verb === 'retire') return say(`no answer shows ${name} (#${before.lineage}) any more`, `${name} (#${before.lineage}) nu mai apare în niciun răspuns`);
  const isNew = (field) => JSON.stringify(after[field]) !== JSON.stringify(before?.[field]);
  // Of an entry that stays where it was, only what is different now: the time alone would look as if nothing else had changed.
  const isDetail = ['update', 'fix'].includes(verb);
  const isTold = { when: after.when && (!isDetail || isNew('when')), where: after.where && (verb === 'move' || isNew('where')) };
  const now = [isTold.when && fieldText('when', after.when, cal), isTold.where && esc(after.where)].filter(Boolean).join(', ');
  return inOne([`${say(...CHANGES[verb].did)} ${name}${now && `: ${now}`}`, ...(isDetail ? detailsOf(after, before, cal) : [])]);
}

/** What was saved, in short: the last change may not be the one its author had in mind. */
export function savedText(steps, cal, labelOf) {
  const say = sayIn(cal.lang);
  const { shown, hidden } = page(steps, { limit: NAMED });
  const lines = shown.map((s) => didText(s, cal, labelOf));
  if (steps.length === 1) return `${say('Saved.', 'Salvat.')} ${sentence(lines[0])}`;
  return [
    `${say(`Saved ${steps.length} changes`, `Am salvat ${countRo(steps.length, 'schimbare', 'schimbări')}`)}:`,
    bullet(lines.map((line) => line.replace(/^I /, ''))),
    ...(hidden ? [moreText(hidden, cal.lang)] : []),
  ].join('\n');
}

/** What is true again after an undo, a line for each change it took back. @param {object[]} steps  Those of the undo. */
export function restoredText(steps, cal, labelOf) {
  const say = sayIn(cal.lang);
  const one = (step) => {
    const { verb, key, before, after, status } = step;
    if (verb === 'weeks') return after.weeks.length ? `${say('The weeks are numbered as before', 'Săptămânile sunt numerotate ca înainte')}: ${calendarText(after, cal)}` : say('The weeks have no numbers any more', 'Săptămânile nu mai au numere');
    if (verb !== 'undo') return namingText(step, cal, labelOf);
    const name = b(esc(labelOf(key)));
    if (status === 'retired') return say(`${name} (#${before.lineage}) is no longer saved, because it was new`, `${name} (#${before.lineage}) nu mai apare, pentru că era ceva nou`);
    const isBack = before.status !== 'active' && before.status !== status;
    const mark = status === 'cancelled' ? say(', marked as cancelled', ', cu mențiunea ANULAT') : '';
    // When only the state or the text was different, the time would not say what is back.
    const isDetail = !isBack && ['when', 'where'].every((f) => JSON.stringify(after[f]) === JSON.stringify(before[f]));
    const details = isDetail ? detailsOf(after, before, cal) : [];
    return inOne([`${name} ${isBack ? say('is back', 'a revenit') : say('is as before', 'e ca înainte')}${mark}${details.length ? '' : `: ${gistText(after, cal)}`}`, ...details]);
  };
  const { shown, hidden } = page([...steps].reverse(), { limit: NAMED }); // an undo begins with the last change
  return [bullet(shown.map(one)), ...(hidden ? [moreText(hidden, cal.lang)] : [])].join('\n');
}

/** Entries as an admin manages them: with the number and the key to type. */
export function entriesText(entries, cal) {
  const say = sayIn(cal.lang);
  const state = (e) => (e.status === 'cancelled' ? say('cancelled', 'anulat') : e.certainty === 'tentative' ? fieldText('certainty', e.certainty, cal) : '');
  const ending = (e) => (cal.lang === 'ro' && ['rule', 'info'].includes(e.kind) ? 'ă' : ''); // "regulă, anulată"
  const what = (e) => [
    fieldText('kind', e.kind, cal),
    state(e) && `${state(e)}${ending(e)}`,
    e.groups && `${say('for', 'pentru')} ${e.groups.join(', ')}`,
    e.until && `${say('until', 'până pe')} ${dayText(e.until, cal)}`,
  ].filter(Boolean).join(', ');
  const content = (e) => [e.when && fieldText('when', e.when, cal), e.where && esc(e.where), e.text && inShort(e.text)].filter(Boolean).join('; ') || (e.urls ?? []).map((u) => u.url).join(' ');
  return entries.map((e) => `- #${e.lineage} ${code(e.key)} ${i(what(e))}: ${content(e)}`).join('\n');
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
  const say = sayIn(cal.lang);
  const change = (e, before) => {
    const fields = Object.keys(FIELD_NAMES).filter((f) => JSON.stringify(e[f]) !== JSON.stringify(before[f]));
    const typed = fields.map((f) => (e[f] === undefined ? `${say('without', 'fără')} ${FIELD_NAMES[f]}` : `${FIELD_NAMES[f]}: ${typedText(f, e[f])}`)).join('; ');
    const done = say(...CHANGES[e.change].done);
    if (e.change === 'cancel' || e.change === 'retire') return [done, typed].filter(Boolean).join(': ');
    const state = e.status === before.status ? '' : say(...STATUS[`${before.status} ${e.status}`]);
    if (!state && !typed) return `${done}: ${say('nothing changed', 'nicio schimbare')}`;
    // "Taken back: where: Room 2" would read as if the room were gone.
    if (e.change === 'undo') return `${done}, ${say('so', 'deci')} ${[state, typed && `${say('again', 'din nou')} ${typed}`].filter(Boolean).join('; ')}`;
    return `${done}: ${[state, typed].filter(Boolean).join('; ')}`;
  };
  return versions.map((e, n) => {
    const by = nameOf ? say(`, by ${nameOf(e.by)}`, `, ${nameOf(e.by)}`) : '';
    const before = versions[n - 1] ?? { status: 'active', certainty: 'confirmed', kind: usualKind(e) };
    return `- ${dayText(dayOf(e.at), cal)}${by}${say(':', ',')} ${change(e, before)}`;
  }).join('\n');
}
