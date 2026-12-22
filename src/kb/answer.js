import { b, esc, i } from '../core/format.js';
import { clausesOf, isNamed, means, readQuestion, sameWord } from './asked.js';
import { addDays, dayOf, weekDates, weekdayOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, spelled } from './label.js';
import { dayText, excerpt, labeller, rangeText, slotText } from './present.js';
import { languageOf, WORDS } from './words.js';

/**
 * Answer a question from the knowledge base, in the language it was asked in and without a language model:
 * keep the entries that fit what it names, and print them as the admins recorded them. Nothing is inferred,
 * so an answer is never more certain than its source. What the base does not have is said first, before
 * anything that is only close.
 */

const SHOWN = 5; // entries in one answer; more than that no longer reads as an answer
const SHOWN_OF_A_DAY = 10; // but a day or a week is asked about to see all of it
const ASKED = 1000; // characters of a question that are read
const ASKED_AT_ONCE = 4; // questions in one message

const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** What subjects are called: their key, their label and their other names. */
export function namesOf(kb) {
  const names = kb.aliases();
  for (const n of kb.nodes()) {
    if (n.key.includes('/')) continue;
    for (const form of new Set([n.key.replace(/-/g, ' '), fold(n.label)])) names.push({ form, key: n.key, exact: isEverydayWord(form) });
  }
  return names;
}

/** 'report-2' is the report number 2. A key without a subject is only the thing. */
export function kindOf(entry) {
  const [, name = '', number] = /^(.*?)(?:-(\d+))?$/.exec(entry.key.split('/')[1] ?? entry.key);
  return { name, number };
}

/** "exam" is any exam, and "report 2" only that one. */
export const isKind = (entry, { name, number }) => (!number || kindOf(entry).number === number) && isNamed(kindOf(entry).name, name);

/** Whether an entry is about one of the subjects. */
export const isAbout = (entry, keys) => keys.some((k) => entry.key === k || entry.key.startsWith(`${k}/`));

/** What an entry says in words of its own. */
const saidIn = (e) => fold([e.text, e.note, ...(e.urls ?? []).map((u) => u.label)].filter(Boolean).join(' '));

/** What readQuestion has to know of the entries. */
export const thingsIn = (entries) => ({
  things: entries.map(kindOf),
  groups: new Set(entries.flatMap((e) => [...(e.groups ?? []), ...(e.when ?? []).flatMap((s) => s.groups ?? [])])),
  places: [...new Set(entries.map((e) => fold(e.where ?? '')))],
  written: new Set(entries.flatMap((e) => wordsOf(`${saidIn(e)} ${e.where ?? ''}`))),
});

/** The name of a kind as the reader would say it. */
function kindText({ name, typed, number }, lang) {
  const names = KINDS.find(({ en }) => en[0] === name);
  const said = names && ([...names.en, ...names.ro].find((n) => sameWord(fold(typed), n)) ?? names[lang][0]);
  return `${spelled(said ?? name)}${number ? ` ${number}` : ''}`;
}

/** The first and last day a time covers; undefined when it has no date yet. */
function span(slot, weeks) {
  if (slot.type === 'at') return { from: slot.date, to: slot.dateTo ?? slot.date };
  if (slot.type !== 'week') return undefined;
  const from = weekDates(slot.weekFrom, weeks);
  const to = weekDates(slot.weekTo, weeks);
  return from && to ? { from: from.from, to: to.to } : undefined;
}

/** The first day from `from` on that a weekly time takes place, at the latest on `to`. Not in a break. */
function nextWeekly(slot, from, to, breaks) {
  for (let d = addDays(from, (slot.weekday - weekdayOf(from) + 7) % 7); d <= to; d = addDays(d, 7)) if (!breaks.some((x) => x.from <= d && d <= x.to)) return d;
  return undefined;
}

/** Whether a time of an entry is in the asked one. */
export function isIn(slot, time, entry, { weeks, breaks }) {
  if (time.week && slot.type === 'week' && slot.weekFrom <= time.week && time.week <= slot.weekTo) return true;
  if (!time.from) return false;
  if (slot.type === 'weekly' && slot.weekday === time.weekday) return true; // "on Fridays" is every Friday, also in a break
  if (slot.type === 'weekly') return !!nextWeekly(slot, time.from, entry.until && entry.until < time.to ? entry.until : time.to, breaks);
  const s = span(slot, weeks);
  return !!s && s.from <= time.to && s.to >= time.from;
}

/** The entries with a time in the asked one, each with only those times. */
export const during = (entries, time, cal) => entries.map((e) => ({ ...e, when: e.when?.filter((s) => isIn(s, time, e, cal)) })).filter((e) => e.when?.length);

/** '101/1' concerns group 101, and the whole of 101 concerns '101/1'. */
const concerns = (groups, asked) => !groups?.length || asked.some((a) => groups.some((g) => g === a || g.startsWith(`${a}/`) || a.startsWith(`${g}/`)));

/** The entries meant for the groups, each with only the times that are for them. */
const forGroups = (entries, groups) =>
  entries
    .filter((e) => concerns(e.groups, groups))
    .map((e) => (e.when ? { ...e, when: e.when.filter((s) => concerns(s.groups, groups)) } : e))
    .filter((e) => !e.when || e.when.length);

/** Whether every dated time of an entry is behind us. */
function isPast(entry, { weeks, today }) {
  const spans = (entry.when ?? []).map((s) => span(s, weeks));
  return spans.length > 0 && spans.every((s) => s && s.to < today);
}

/** Sorts by day, then by hour. What lasts a whole week comes after what has an hour on the same day. */
function order(entry, from, { weeks, breaks }) {
  const starts = (entry.when ?? []).map((s) => {
    const day = s.type === 'weekly' ? nextWeekly(s, from, addDays(from, 60), breaks) : span(s, weeks)?.from;
    return day && `${day < from && (s.dateTo || s.type === 'week') ? from : day} ${s.type === 'week' ? '~' : (s.start ?? '')}`;
  });
  return starts.filter(Boolean).sort()[0] ?? '~';
}

/** The entries by their first time from `from` on. */
export function byDay(entries, from, cal) {
  const keys = new Map(entries.map((e) => [e, order(e, from, cal)]));
  return [...entries].sort((x, y) => (keys.get(x) < keys.get(y) ? -1 : keys.get(x) > keys.get(y) ? 1 : x.lineage - y.lineage));
}

/** The entries that are still worth showing. */
export const current = (kb, today) => kb.heads().filter((e) => !e.until || e.until >= today);

/**
 * The entries that mention the words of a question. One that has them all is a match; failing that, one that
 * has a word in its name. A word that is only somewhere in a text proves little on its own, and so does one that is
 * only the start of a name: "prog" can be programming, but "work" is no workshop when nothing else fits.
 */
function mentioning(entries, words, labelOf) {
  if (!words.length) return [];
  const has = (tokens, word) => tokens.some((t) => means(word, t) || sameWord(t, word));
  const scored = entries.map((entry) => {
    const name = wordsOf([entry.key, labelOf(entry.key), ...(entry.urls ?? []).map((u) => u.label)].join(' '));
    const text = wordsOf([entry.text, entry.note, entry.where].filter(Boolean).join(' '));
    const inName = words.filter((w) => has(name, w)).length;
    return { entry, inName, all: words.every((w) => has(name, w) || has(text, w) || (w.length > 2 && name.some((t) => t.startsWith(w)))) };
  });
  const full = scored.filter((s) => s.all);
  return (full.length ? full : scored.filter((s) => s.inName)).sort((x, y) => y.inName - x.inName).map((s) => s.entry);
}

function entryText(entry, cal, labelOf, alone) {
  const w = WORDS[cal.lang];
  const state = entry.status === 'cancelled' ? ` - ${w.cancelled}` : isPast(entry, cal) ? ` (${w.past})` : '';
  const out = [`${b(esc(labelOf(entry.key)))}${state}`];
  if (entry.when) out.push(`${entry.kind === 'deadline' ? w.due : w.when}: ${entry.when.map((s) => slotText(s, cal)).join('; ')}`);
  if (entry.where) out.push(`${w.where}: ${esc(entry.where)}`);
  if (entry.groups?.length) out.push(`${w.for}: ${entry.groups.join(', ')}`);
  if (entry.points !== undefined) out.push(`${w.points}: ${entry.points}`);
  if (entry.text) out.push(esc(alone ? entry.text : excerpt(entry.text)));
  if (entry.note) out.push(i(esc(entry.note)));
  for (const u of entry.urls ?? []) out.push(u.label ? `${esc(u.label)}: ${u.url}` : u.url);
  out.push(i(`${entry.certainty === 'tentative' ? w.tentative : ''}${w.saved} ${dayText(dayOf(entry.at), cal)}`));
  return out.join('\n');
}

const PRICE = /\b(?:how much (?:is|are|does|do|for)|cost(?:s|a|ul|uri\w*)?|pret(?:ul|uri\w*)?|prices?|fees?|tax[ae]\w*|tarif\w*)\b/;

/** What a question asks for that an entry can only hold in its text. */
const FACTS = [
  { asked: /\b(?:cine|cui|who|whom)\b/, name: 'person', isIn: (said) => said !== '' },
  { asked: PRICE, name: 'price', isIn: (said) => PRICE.test(said) || /\b(?:lei|ron|euro?|gratis|gratuit\w*|free)\b/.test(said) },
];

/**
 * The questions in a message, as readQuestion gives them. Two questions are read apart when each names something,
 * and a second one without a subject is about the subject of the first. When the sentence that asks names nothing,
 * the rest of the message says what it is about.
 */
function questionsIn(message, read, entries) {
  const names = (q) => q.about.length > 0 || q.kinds.length > 0 || q.hint === 'contact';
  const texts = [];
  for (const clause of clausesOf(message).slice(0, ASKED_AT_ONCE)) {
    const last = texts.at(-1);
    if (last !== undefined && !(names(read(last)) && names(read(clause)))) texts[texts.length - 1] = `${last} ${clause}`;
    else texts.push(clause);
  }
  const whole = read(message);
  const questions = texts.map(read);
  if (questions.length === 1 && !names(questions[0])) {
    if (!names(whole)) return [whole];
    const kinds = whole.kinds.filter((k) => entries.some((e) => isKind(e, k) && (!whole.about.length || isAbout(e, whole.about))));
    return [{ ...whole, ...questions[0], about: whole.about, kinds, groups: questions[0].groups.length ? questions[0].groups : whole.groups }];
  }
  let subject = questions.length === 1 ? whole.about : [];
  for (const q of questions) {
    if (!q.groups.length) q.groups = whole.groups; // "I am in group 302. When is the course?"
    if (!q.about.length && entries.some((e) => isAbout(e, subject) && q.kinds.some((k) => isKind(e, k)))) q.about = subject;
    subject = q.about;
  }
  return questions;
}

/**
 * @param {string} question   The message without the bot's name.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string }} opts
 * @returns {string | undefined}  undefined when the question names nothing the base knows.
 */
export function answer(question, kb, { today }) {
  const said = question.slice(0, ASKED);
  const cal = { ...kb.calendar(), today, lang: languageOf(said) };
  const labelOf = labeller(kb);
  const entries = current(kb, today);
  const known = { today, names: namesOf(kb), ...thingsIn(entries) };
  const parts = questionsIn(said, (text) => readQuestion(text, known), entries).map((asked) => find(asked, entries, { kb, cal, labelOf }));
  const shown = new Set();
  const out = parts.filter(Boolean).flatMap(({ intro, found = [], limit }) => {
    const news = found.filter((e) => !shown.has(e.lineage)).slice(0, limit);
    for (const e of news) shown.add(e.lineage);
    const all = parts.reduce((n, p) => n + (p?.found?.length ?? 0), 0);
    return [intro, ...news.map((e) => entryText(e, cal, labelOf, all === 1)), found.length > limit && i(WORDS[cal.lang].some(limit, found.length))];
  });
  return out.filter(Boolean).join('\n\n') || undefined;
}

/** The entries that answer one question, and what has to be said before them; undefined when it names nothing known. */
function find(asked, entries, { kb, cal, labelOf }) {
  const { weeks, today } = cal;
  const w = WORDS[cal.lang];
  const { about, kinds, groups, deadlines, hint, place } = asked;
  const time = asked.time?.week ? { ...asked.time, ...weekDates(asked.time.week, weeks) } : asked.time;
  // "The conference schedule" can be that of a subject, or of nothing that is saved.
  const missing = kinds.find((k) => k.named && !entries.some((e) => isKind(e, k)));
  const others = [...asked.others.map((o) => o.word), ...wordsOf(missing?.typed ?? '')];

  const subject = about.map((k) => esc(labelOf(k))).join(', ');
  const kindNames = kinds.filter((k) => k !== missing || kinds.length === 1).map((k) => kindText(k, cal.lang)).join(` ${w.or} `);
  const nothing = (what) => {
    const when = time && (time.from ? rangeText(time.from, time.to, cal) : `${w.week[0]} ${time.week}`);
    const whose = groups.length ? ` ${w.during} ${w.group[groups.length > 1 ? 1 : 0]} ${groups.join(', ')}` : '';
    return `${w.nothing}${what ? ` ${w.about} ${what}` : ''}${whose}${when ? ` ${w.during} ${when}` : ''}.`;
  };
  const onSubject = (list) => (about.length ? list.filter((e) => isAbout(e, about)) : list);
  const ofKind = (list) => (kinds.length ? list.filter((e) => kinds.some((k) => isKind(e, k))) : list);
  const there = (list) => list.filter((e) => fold(e.where ?? '') === place);
  const hinted = (list) => (hint ? list.filter((e) => isKind(e, { name: hint })) : list);

  const mine = groups.length ? forGroups(entries, groups) : entries;
  const named = about.length > 0 || kinds.length > 0;
  let found;
  let intro = '';
  let byDate = true;
  let from = time?.from ?? today;
  if (named) {
    found = ofKind(onSubject(mine));
    if (!found.length && ofKind(onSubject(entries)).length) return { intro: nothing(subject || kindNames) };
    if (found.length && kinds.length) {
      // "the safety training": a word that is in the name of some of them. "the chemistry exam": in none.
      const closer = mentioning(found, others, labelOf).filter((e) => others.some((o) => wordsOf(`${e.key} ${labelOf(e.key)}`).some((t) => means(o, t) || sameWord(t, o))));
      const unknown = asked.others.find((o) => o.named && !PRICE.test(o.word));
      if (closer.length) found = closer;
      else if (missing) intro = `${w.nothing} ${w.about} ${kindText(missing, cal.lang)}. ${w.known} ${kindNames}:`;
      else if (unknown && !about.length && !mentioning(found, [unknown.word], labelOf).length) intro = `${w.nothing} ${w.about} ${esc(unknown.typed)}. ${w.known} ${kindNames}:`;
    }
    if (!found.length && kinds.length) {
      found = mentioning(onSubject(mine), kinds.filter((k) => !k.number).flatMap((k) => wordsOf(k.typed)), labelOf);
      if (!found.length) {
        found = about.length ? onSubject(mine) : [];
        intro = `${w.nothing} ${w.about} ${kindNames}.${found.length ? ` ${w.known} ${subject}:` : ''}`;
        if (!found.length) return { intro };
      }
    }
    if (!found.length) {
      const near = new Set(kb.neighbours(about).map((n) => n.key));
      found = mine.filter((e) => near.has(e.key));
    }
  } else if (place) {
    found = there(mine);
  } else {
    found = mentioning(mine, others, labelOf);
    byDate = false; // by how well they fit
    if (!found.length && (time || groups.length || deadlines || hint)) {
      found = hinted(mine);
      byDate = true;
    }
  }

  if (deadlines && (!named || found.some((e) => e.kind === 'deadline'))) found = found.filter((e) => e.kind === 'deadline');
  if (time) {
    const soon = during(found, time, cal);
    const then = soon.length || !time.later ? soon : during(found, time.later, cal);
    if (then.length) {
      if (then !== soon) from = time.later.from;
      found = then;
      byDate = true;
    } else {
      // Nothing at that time. What is known about the subject may still be the answer. What has no time at all, such
      // as opening hours, is true at any time.
      const known = found.filter((e) => !isPast(e, cal));
      const always = named && known.length > 0 && !known.some((e) => e.when);
      if (!always && (!about.length || !known.length)) return { intro: nothing(subject || kindNames) };
      if (!intro && !always) intro = `${nothing(subject)} ${w.known} ${subject}:`;
      found = known;
    }
  } else if (found.some((e) => !isPast(e, cal))) found = found.filter((e) => !isPast(e, cal));
  if (!kinds.length && hinted(found).length) found = hinted(found);
  if (place && there(found).length) found = there(found);
  else if (place && !about.length && kinds.length && !intro && !found.some((e) => fold(e.where ?? '').includes(place))) intro = `${w.nothing} ${w.about} ${esc(place)}. ${w.known} ${subject || kindNames}:`;
  if (!found.length) return named ? { intro: nothing(subject || kindNames) } : undefined;

  const fact = FACTS.find((f) => f.asked.test(asked.text) && !found.some((e) => f.isIn(saidIn(e))));
  if (fact && named && !intro) intro = `${w[fact.name]} ${w.known} ${subject || kindNames}:`;

  if (byDate) found = byDay(found, from, cal);
  return { intro, found, limit: time ? SHOWN_OF_A_DAY : SHOWN };
}
