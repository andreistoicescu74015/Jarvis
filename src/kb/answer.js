import { b, esc, i } from '../core/format.js';
import { means, readQuestion, sameWord } from './asked.js';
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
const ASKED = 500; // characters of a question that are read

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

/** 'report-2' is the report number 2. */
export function kindOf(entry) {
  const [, name = '', number] = /^(.*?)(?:-(\d+))?$/.exec(entry.key.split('/')[1] ?? '');
  return { name, number };
}

/** The kinds of thing to look for in a question: the usual ones, and the others that entries are about. */
function kindsOf(entries) {
  const inUse = entries.map((e) => kindOf(e).name).filter((name) => name && !KINDS.some((names) => names.some((n) => means(name, n))));
  return [...KINDS.map((names) => names[0]), ...new Set(inUse)];
}

/** "exam" is any exam, "report 2" only that one, and "training" also a safety-training. */
const isKind = (entry, { name, number }) => {
  const kind = kindOf(entry);
  return (!number || kind.number === number) && (kind.name === name || kind.name.split('-').some((part) => part && means(part, name)));
};

/** The name of a kind as the reader would say it. */
function kindText({ name, typed, number }, lang) {
  const names = KINDS.find((n) => n[0] === name);
  const said = names?.find((n) => sameWord(fold(typed), n)) ?? names?.[lang === 'en' ? 0 : 1] ?? name;
  return `${spelled(said)}${number ? ` ${number}` : ''}`;
}

/** The first and last day a time covers; undefined when it has no date yet. */
function span(slot, weeks) {
  if (slot.type === 'at') return { from: slot.date, to: slot.date };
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
function isIn(slot, time, entry, { weeks, breaks }) {
  if (time.week && slot.type === 'week' && slot.weekFrom <= time.week && time.week <= slot.weekTo) return true;
  if (!time.from) return false;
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
    return day && `${day < from && s.type === 'week' ? from : day} ${s.type === 'week' ? '~' : (s.start ?? '')}`;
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
 * has a word in its name. A word that is only somewhere in a text proves little on its own.
 */
function mentioning(entries, words, labelOf) {
  if (!words.length) return [];
  const has = (tokens, word) => tokens.some((t) => sameWord(word, t) || sameWord(t, word));
  const scored = entries.map((entry) => {
    const name = wordsOf([entry.key, labelOf(entry.key), ...(entry.urls ?? []).map((u) => u.label)].join(' '));
    const text = wordsOf([entry.text, entry.note, entry.where].filter(Boolean).join(' '));
    const inName = words.filter((w) => has(name, w) || (w.length > 2 && name.some((t) => t.startsWith(w)))).length;
    return { entry, inName, all: words.every((w) => has(name, w) || has(text, w) || (w.length > 2 && name.some((t) => t.startsWith(w)))) };
  });
  const full = scored.filter((s) => s.all);
  return (full.length ? full : scored.filter((s) => s.inName)).sort((x, y) => y.inName - x.inName).map((s) => s.entry);
}

function entryText(entry, cal, labelOf, alone) {
  const w = WORDS[cal.lang];
  const state = entry.status === 'cancelled' ? ` - ${w.cancelled}` : isPast(entry, cal) ? ` (${w.past})` : '';
  const out = [`${b(esc(labelOf(entry.key)))}${state}`];
  if (entry.when) out.push(`${w.when}: ${entry.when.map((s) => slotText(s, cal)).join('; ')}`);
  if (entry.where) out.push(`${w.where}: ${esc(entry.where)}`);
  if (entry.groups?.length) out.push(`${w.for}: ${entry.groups.join(', ')}`);
  if (entry.points !== undefined) out.push(`${w.points}: ${entry.points}`);
  if (entry.text) out.push(esc(alone ? entry.text : excerpt(entry.text)));
  if (entry.note) out.push(i(esc(entry.note)));
  for (const u of entry.urls ?? []) out.push(u.label ? `${esc(u.label)}: ${u.url}` : u.url);
  out.push(i(`${entry.certainty === 'tentative' ? w.tentative : ''}${w.saved} ${dayText(dayOf(entry.at), cal)}`));
  return out.join('\n');
}

/**
 * @param {string} question   The message without the bot's name.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string }} opts
 * @returns {string | undefined}  undefined when the question names nothing the base knows.
 */
export function answer(question, kb, { today }) {
  const { weeks, breaks } = kb.calendar();
  const said = question.slice(0, ASKED);
  const cal = { weeks, breaks, today, lang: languageOf(said) };
  const w = WORDS[cal.lang];
  const labelOf = labeller(kb);
  const entries = current(kb, today);
  const groupsInUse = new Set(entries.flatMap((e) => [...(e.groups ?? []), ...(e.when ?? []).flatMap((s) => s.groups ?? [])]));
  const asked = readQuestion(said, { today, names: namesOf(kb), kinds: kindsOf(entries), groups: groupsInUse });
  const { about, kinds, groups, deadlines } = asked;
  const time = asked.time?.week ? { ...asked.time, ...weekDates(asked.time.week, weeks) } : asked.time;
  const others = asked.others.map((o) => o.word);

  const subject = about.map((k) => esc(labelOf(k))).join(', ');
  const kindNames = kinds.map((k) => kindText(k, cal.lang)).join(` ${w.or} `);
  const nothing = (what) => {
    const when = time && (time.from ? rangeText(time.from, time.to, cal) : `${w.week[0]} ${time.week}`);
    const whose = groups.length ? ` ${w.during} ${w.group[groups.length > 1 ? 1 : 0]} ${groups.join(', ')}` : '';
    return `${w.nothing}${what ? ` ${w.about} ${what}` : ''}${whose}${when ? ` ${w.during} ${when}` : ''}.`;
  };
  const onSubject = (list) => (about.length ? list.filter((e) => about.some((k) => e.key === k || e.key.startsWith(`${k}/`))) : list);
  const ofKind = (list) => (kinds.length ? list.filter((e) => kinds.some((k) => isKind(e, k))) : list);

  const mine = groups.length ? forGroups(entries, groups) : entries;
  const named = about.length > 0 || kinds.length > 0;
  let found;
  let intro = '';
  let byDate = true;
  if (named) {
    found = ofKind(onSubject(mine));
    if (!found.length && ofKind(onSubject(entries)).length) return nothing(subject || kindNames);
    if (found.length && kinds.length) {
      // "the safety training": a word that is in the name of some of them. "the chemistry exam": in none.
      const closer = mentioning(found, others, labelOf).filter((e) => others.some((o) => wordsOf(`${e.key} ${labelOf(e.key)}`).some((t) => sameWord(o, t) || sameWord(t, o))));
      const unknown = asked.others.find((o) => o.named);
      if (closer.length) found = closer;
      else if (unknown && !about.length && !mentioning(found, [unknown.word], labelOf).length) intro = `${w.nothing} ${w.about} ${esc(unknown.typed)}. ${w.known} ${kindNames}:`;
    }
    if (!found.length && kinds.length) {
      found = mentioning(onSubject(mine), kinds.filter((k) => !k.number).flatMap((k) => wordsOf(k.typed)), labelOf);
      if (!found.length) {
        found = about.length ? onSubject(mine) : [];
        intro = `${w.nothing} ${w.about} ${kindNames}.${found.length ? ` ${w.known} ${subject}:` : ''}`;
        if (!found.length) return intro;
      }
    }
    if (!found.length) {
      const near = new Set(kb.neighbours(about).map((n) => n.key));
      found = mine.filter((e) => near.has(e.key));
    }
  } else {
    found = mentioning(mine, others, labelOf);
    byDate = false; // by how well they fit
    if (!found.length && (time || groups.length || deadlines)) {
      found = mine;
      byDate = true;
    }
  }

  if (deadlines && (!named || found.some((e) => e.kind === 'deadline'))) found = found.filter((e) => e.kind === 'deadline');
  if (time) {
    const then = during(found, time, cal);
    if (then.length) {
      found = then;
      byDate = true;
    } else {
      // Nothing at that time. What is known about the subject may still be the answer, such as opening hours.
      const known = found.filter((e) => !isPast(e, cal));
      if (!about.length || !known.length) return nothing(subject || kindNames);
      if (!intro) intro = `${nothing(subject)} ${w.known} ${subject}:`;
      found = known;
    }
  } else if (found.some((e) => !isPast(e, cal))) found = found.filter((e) => !isPast(e, cal));
  if (!found.length) return named ? nothing(subject || kindNames) : undefined;

  if (byDate) found = byDay(found, time?.from ?? today, cal);
  const shown = time ? SHOWN_OF_A_DAY : SHOWN;
  const out = found.slice(0, shown).map((e) => entryText(e, cal, labelOf, found.length === 1));
  if (found.length > shown) out.push(i(w.some(shown, found.length)));
  return [intro, ...out].filter(Boolean).join('\n\n');
}
