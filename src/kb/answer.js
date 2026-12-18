import { b, code, esc, i } from '../core/format.js';
import { addDays, dayOf, weekDates, weekOf, weekdayOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, spelled, TYPES } from './label.js';
import { dayText, labeller, rangeText, slotText } from './present.js';

/**
 * Answer a question from the knowledge base, without a language model: find what the question names
 * (a subject, a kind of activity, a group, a time), keep the entries that fit, and print them as the
 * admins recorded them. Nothing is inferred, so an answer is never more certain than its source.
 */

const SHOWN = 5; // entries in one answer; more than that no longer reads as an answer
const EXCERPT = 300; // characters of a text when the answer has more than one entry

/** The part of a word its endings do not change: "factura" and "facturile" share "factur". */
const stem = (w) => (w.length > 3 ? w.replace(/(i|e|a|u)+$/, '') : w);

/** Whether `word` from a question is an inflected form of `name`. */
function sameWord(word, name) {
  if (word === name) return true;
  const s = stem(name);
  return s.length >= 3 && !/\d/.test(name) && word.startsWith(s) && word.length - s.length <= 5;
}

const wordsOf = (text) => text.split(/[^\p{L}\p{N}/]+/u).filter(Boolean);

/** Where `name` (one or more words) starts in the question, or -1. */
function find(words, name) {
  const parts = name.split(/[\s-]+/);
  return words.findIndex((_, at) => parts.every((p, n) => words[at + n] !== undefined && sameWord(words[at + n], p)));
}

/** The nodes the question names, by key, alias or label. The longest name wins over a part of it. */
function namedKeys(question, words, kb) {
  const asTyped = wordsOf(question);
  const forms = kb.aliases().map((a) => ({ form: a.form, key: a.key, exact: a.exact }));
  for (const n of kb.nodes()) {
    if (n.key.includes('/')) continue;
    for (const form of new Set([n.key.replace(/-/g, ' '), fold(n.label)])) forms.push({ form, key: n.key, exact: isEverydayWord(form) });
  }
  const hits = forms
    .map((f) => ({ ...f, size: f.form.split(' ').length, at: f.exact ? asTyped.indexOf(f.form.toUpperCase()) : find(words, fold(f.form)) }))
    .filter((f) => f.at >= 0);
  const longest = Math.max(0, ...hits.map((h) => h.size));
  return [...new Set(hits.filter((h) => h.size === longest || longest === 1).map((h) => h.key))];
}

// What a question is made of besides its subject; searching for these would match every entry.
const QUESTION_WORDS = new Set(
  ('este sunt era fi avem aveti aveam aveau vrea vreau stie stii stiti poate pot care cand unde cum cine cat cate cati cata despre pentru mai bun buna dar daca acum iar tot toate tu el ea noi voi asta acesta aceasta ala cumva te rog mersi salut buna ' +
    'is are was were the an and or of to for when where what who how which please thanks hello hi').split(' '),
);

const DAY_WORDS = [['luni', 'monday'], ['marti', 'tuesday'], ['miercuri', 'wednesday'], ['joi', 'thursday'], ['vineri', 'friday'], ['sambata', 'saturday'], ['duminica', 'sunday']];

/** The days the question is about, as a range, or undefined when it names none. */
function askedRange(text, words, { weeks, today }) {
  const week = (n) => weekDates(n, weeks);
  const numbered = text.match(/\b(?:saptamana|sapt|week)\s+(\d{1,2})\b/);
  if (numbered) return week(Number(numbered[1]));
  const monday = addDays(today, 1 - weekdayOf(today));
  if (/\b(saptamana (viitoare|urmatoare)|next week)\b/.test(text)) return { from: addDays(monday, 7), to: addDays(monday, 13) };
  if (/\b(saptamana (asta|aceasta|curenta)|this week)\b/.test(text)) return { from: today, to: addDays(monday, 6) };
  const on = (date) => ({ from: date, to: date });
  const says = (...any) => any.some((w) => words.includes(w));
  if (says('azi', 'astazi', 'today')) return on(today);
  if (says('poimaine')) return on(addDays(today, 2));
  if (says('maine', 'tomorrow')) return on(addDays(today, 1));
  const day = DAY_WORDS.findIndex((names) => says(...names));
  return day < 0 ? undefined : on(addDays(today, (day + 1 - weekdayOf(today) + 7) % 7));
}

/** The first and last day a time covers; undefined when it has no date yet. */
function span(slot, weeks) {
  if (slot.type === 'at') return { from: slot.date, to: slot.date };
  if (slot.type !== 'week') return undefined;
  const from = weekDates(slot.weekFrom, weeks);
  const to = weekDates(slot.weekTo, weeks);
  return from && to ? { from: from.from, to: to.to } : undefined;
}

function inRange(slot, range, weeks) {
  if (slot.type === 'weekly') {
    for (let d = range.from; d <= range.to; d = addDays(d, 1)) if (weekdayOf(d) === slot.weekday && weekOf(d, weeks)) return true;
    return false;
  }
  const s = span(slot, weeks);
  return !!s && s.from <= range.to && s.to >= range.from;
}

/** '101/1' concerns group 101, and the whole of 101 concerns '101/1'. */
const concerns = (groups, asked) => !groups?.length || asked.some((a) => groups.some((g) => g === a || g.startsWith(`${a}/`) || a.startsWith(`${g}/`)));

/** Whether every dated time of an entry is behind us. */
function isPast(entry, { weeks, today }) {
  const spans = (entry.when ?? []).map((s) => span(s, weeks));
  return spans.length > 0 && spans.every((s) => s && s.to < today);
}

function firstDay(entry, weeks) {
  return (entry.when ?? []).map((s) => span(s, weeks)?.from).filter(Boolean).sort()[0] ?? '9999';
}

const excerpt = (text) => (text.length > EXCERPT ? `${text.slice(0, EXCERPT).replace(/\s+\S*$/, '')} [...]` : text);

function entryText(entry, cal, labelOf, alone) {
  const past = isPast(entry, cal);
  const state = entry.status === 'cancelled' ? ' - ANULAT' : past ? ' (a trecut)' : '';
  const out = [`${b(esc(labelOf(entry.key)))}${state}`];
  if (entry.when) out.push(`Când: ${entry.when.map((s) => slotText(s, cal)).join('; ')}`);
  if (entry.where) out.push(`Unde: ${esc(entry.where)}`);
  if (entry.groups?.length) out.push(`Pentru: ${entry.groups.join(', ')}`);
  if (entry.points !== undefined) out.push(`Punctaj: ${entry.points}`);
  if (entry.text) out.push(esc(alone ? entry.text : excerpt(entry.text)));
  if (entry.note) out.push(i(esc(entry.note)));
  for (const u of entry.urls ?? []) out.push(u.label ? `${esc(u.label)}: ${u.url}` : u.url);
  out.push(i(`${entry.certainty === 'tentative' ? 'neconfirmat, ' : ''}anunțat pe ${dayText(dayOf(entry.at), cal.today)}`));
  return out.join('\n');
}

/**
 * What kinds of thing a question asks for: "testul" is any test, "testul 2" only test-2.
 *
 * @returns {{ name: string, fits: (type: string | undefined) => boolean }[]}
 */
function askedTypes(words, entries) {
  const inUse = entries.map((e) => e.key.split('/')[1]?.replace(/-\d+$/, '')).filter(Boolean);
  return [...new Set([...TYPES, ...inUse])].flatMap((base) => {
    const at = find(words, base);
    if (at < 0) return [];
    const number = /^\d{1,2}$/.exec(words[at + base.split('-').length] ?? '')?.[0];
    const name = number ? `${base}-${number}` : base;
    return [{ name, fits: (type) => type === name || (!number && type?.replace(/-\d+$/, '') === base) }];
  });
}

/** Entries on the nodes linked to the ones asked about, for a subject with nothing of its own. */
function nearby(about, entries, kb) {
  const near = new Set(kb.neighbours(about).map((n) => n.key));
  return entries.filter((e) => near.has(e.key));
}

/**
 * @param {string} question   The message without the bot's name.
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ today: string }} opts
 * @returns {string | undefined}  undefined when the question names nothing the base knows.
 */
export function answer(question, kb, { today }) {
  const cal = { weeks: kb.weeks(), today };
  const labelOf = labeller(kb);
  const text = fold(question);
  const words = wordsOf(text);
  const range = askedRange(text, words, cal);
  const groups = [...text.matchAll(/\b(\d{3})(?:\s?\/\s?(\d))?\b/g)].map((m) => (m[2] ? `${m[1]}/${m[2]}` : m[1]));
  const deadlines = words.some((w) => w.startsWith('deadline') || w.startsWith('termen'));

  let entries = kb.heads().filter((e) => !e.until || e.until >= today);
  if (groups.length) {
    entries = entries
      .filter((e) => concerns(e.groups, groups))
      .map((e) => (e.when ? { ...e, when: e.when.filter((s) => concerns(s.groups, groups)) } : e))
      .filter((e) => !e.when || e.when.length);
  }

  const about = namedKeys(question, words, kb);
  const named = about.length ? entries.filter((e) => about.some((k) => e.key === k || e.key.startsWith(`${k}/`))) : entries;
  const types = askedTypes(words, entries);
  const aboutText = about.map((k) => esc(labelOf(k))).join(', ');
  const mentioning = (query) => {
    const hits = kb.search(query, { limit: 50 }).map((h) => h.lineage);
    return hits.map((l) => named.find((e) => e.lineage === l)).filter(Boolean);
  };

  let found;
  let intro = '';
  let byDate = true;
  if (types.length) {
    found = named.filter((e) => types.some((t) => t.fits(e.key.split('/')[1])));
    if (!found.length) found = mentioning(types.filter((t) => !/\d$/.test(t.name)).map((t) => t.name).join(' '));
    if (!found.length && about.length && named.length) {
      found = named;
      intro = `Nu am nimic anunțat despre ${types.map((t) => spelled(t.name)).join(' sau ')}. Ce știu despre ${aboutText}:`;
    }
  } else if (about.length) found = named.length ? named : nearby(about, entries, kb);
  else if (range || groups.length || deadlines) found = entries;
  else {
    found = mentioning(words.filter((w) => !QUESTION_WORDS.has(w) && !isEverydayWord(w)).join(' '));
    byDate = false; // by relevance
  }

  if (deadlines && (!about.length || found.some((e) => e.kind === 'deadline'))) found = found.filter((e) => e.kind === 'deadline');
  if (range) found = found.filter((e) => e.when?.some((s) => inRange(s, range, cal.weeks)));
  else if (found.some((e) => !isPast(e, cal))) found = found.filter((e) => !isPast(e, cal));
  if (!found.length) {
    if (!about.length && !range) return undefined;
    const when = range ? ` pentru ${rangeText(range.from, range.to, today)}` : '';
    return `Nu am nimic anunțat${about.length ? ` despre ${aboutText}` : ''}${when}.`;
  }

  if (byDate) found = [...found].sort((x, y) => firstDay(x, cal.weeks).localeCompare(firstDay(y, cal.weeks)) || x.lineage - y.lineage);
  const out = found.slice(0, SHOWN).map((e) => entryText(e, cal, labelOf, found.length === 1));
  if (found.length > SHOWN) out.push(i(`Am arătat ${SHOWN} din ${found.length}. Întreabă mai precis, de exemplu ${code('jarvis când e ședința la atlas')}.`));
  return [intro, ...out].filter(Boolean).join('\n\n');
}
