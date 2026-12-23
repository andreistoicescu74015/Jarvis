import { b, esc, i } from '../core/format.js';
import { clausesOf, isNamed, isUsual, means, readQuestion, sameWord } from './asked.js';
import { addDays, dayOf, weekDates, weekdayOf, weekOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, spelled, USUAL_NAMES } from './label.js';
import { dayText, excerpt, labeller, rangeText, slotText } from './present.js';
import { isSmallTalk, languageOf, WORDS } from './words.js';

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

/** The usual word of a name that says what it is: "safety training" is a training, and "inscriere excursie" is no trip. */
const headOf = (name) => name.split('-').filter(isUsual).at(languageOf(name) === 'en' ? -1 : 0) ?? '';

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

/** The entries that are not behind us, each with only the times that are not. */
export const ahead = (entries, cal) => entries.filter((e) => !isPast(e, cal)).map((e) => (e.when ? { ...e, when: e.when.filter((s) => !isPast({ when: [s] }, cal)) } : e));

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
/** "What is the registration fee?", and not when it is due or where the price list is. */
const HOW_MUCH = /\b(?:(?:how much|cat)(?! (?:mai )?(?:time|timp)\b)|cost[a-z]*|(?:what(?:.s| is| are) the|care (?:e|este)) (?:\w+ )?(?:prices?|fees?|pret|tax[ae]|tarif)\w*(?! (?:list|link)))\b/;

/** "When was the last meeting?" is also about the times that have passed, and "was the meeting moved?" is not. */
const PAST = /\b(?:(?:when|where|what|who|how)(?: \w+)? (?:was|were|did)|(?:cand|unde|ce|cine|cum)(?: \w+)? (?:(?:a|am|ati|au) (?:mai )?(?:fost|avut)|s-au? tinut|era|erau))\b/;

// The past tense in Romanian. "Am avut" is, and "am laborator" is about a laboratory still to come.
const PERFECT = '(?:a|am|ai|ati|au) (?:mai )?\\w*(?:[aiu]t|fost)';
const HAPPENED = new RegExp(`\\b(?:miss(?:ed)?|happened|was|were|did|era|erau|${PERFECT})\\b`);
/** "I missed it last week, when is the next one?" tells of last week, and asks about what is to come. */
const TOLD = /\b(?:last|trecuta?|yesterday|ieri)\b/;
const TO_COME = new RegExp(`\\b(?:when(?:.?s| is| are| do| does| can| will)|next|urmeaza|urmato\\w+|cand (?!(?:\\w+-)?${PERFECT}\\b|era)\\w+)\\b`);

const WHICH_WEEK = /\b(?:(?:what|which) week (?:is (?:it|this)(?! (?:in|next|going))|it is|are we(?! (?:off|out|next|going)))|(?:ce|cata) sapt(?:amana)? suntem|(?<!\bin )(?:ce|cata) sapt(?:amana)? (?:e|este|avem)(?! urmato))\b/;

/** The numbered week that today is in, or the next one. */
function weekText(cal) {
  const text = (n) => slotText({ type: 'week', weekFrom: n, weekTo: n }, cal);
  const n = weekOf(cal.today, cal.weeks);
  const next = cal.weeks.find((x) => x.monday > cal.today);
  return n ? WORDS[cal.lang].isWeek(text(n)) : WORDS[cal.lang].noWeek(next && text(next.n));
}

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
function questionsIn(message, read, entries, today) {
  const names = (q) => q.about.length > 0 || q.kinds.length > 0 || q.hint === 'contact' || WHICH_WEEK.test(q.text);
  const texts = [];
  for (const clause of clausesOf(message).slice(0, ASKED_AT_ONCE)) {
    const last = texts.at(-1);
    if (last !== undefined && !(names(read(last)) && names(read(clause)))) texts[texts.length - 1] = `${last} ${clause}`;
    else texts.push(clause);
  }
  const whole = read(message);
  const questions = texts.map(read);
  if (questions.length === 1 && !names(questions[0])) {
    // "I was away last week. Who has the key?" is not about that week, and "I was away last week. What did I miss?" is.
    const isOnlyTold = whole.time?.to < today && !HAPPENED.test(questions[0].text);
    if (!names(whole)) return [{ ...whole, time: questions[0].time ?? (isOnlyTold ? undefined : whole.time) }];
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
  const said = question.slice(0, ASKED).replace(/(?<!\p{L})(s[aă]pt|nr|gr)\.(?= )/giu, '$1'); // or the sentence would end there
  const cal = { ...kb.calendar(), today, lang: languageOf(said) };
  const labelOf = labeller(kb);
  const entries = current(kb, today);
  const subjects = new Set(kb.nodes().filter((n) => n.key.includes('/')).map((n) => n.key.split('/')[0]));
  const heads = entries.map((e) => ({ key: e.key, name: kindOf(e).name, head: headOf(kindOf(e).name) }));
  // "Meeting" with nothing under it, next to "atlas/meeting", is one more meeting and no subject. The word asks for all of them.
  // Only a usual name does so by its meaning: "harta" (a map) has the letters of "hartie" (a paper), and is none.
  const isLike = (form, e) => e.name === form.replaceAll(' ', '-') || (USUAL_NAMES.has(form) && means(e.head, form));
  const isThing = ({ form, key }) => !subjects.has(key) && (means(form, 'event') || heads.some((e) => e.key !== key && isLike(form, e)));
  const known = { today, names: namesOf(kb), isThing, ...thingsIn(entries) };
  const parts = questionsIn(said, (text) => readQuestion(text, known), entries, today).map((asked) => find(asked, entries, { kb, cal, labelOf }));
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
  const { about, groups, deadlines, hint, place } = asked;
  const isOnlyTold = asked.time?.to < today && TOLD.test(asked.text) && TO_COME.test(asked.text);
  const given = isOnlyTold ? undefined : asked.time?.week ? { ...asked.time, ...weekDates(asked.time.week, weeks) } : asked.time;
  const time = given?.upTo && given.to > today ? { from: today, to: given.to } : given;
  // "In which week is the exam" is about the exam.
  const rest = asked.text.replace(/\b(?:week|sapt(?:amana)?|today|azi|astazi|stie cineva|stiu)\b/g, '');
  if (WHICH_WEEK.test(asked.text) && isSmallTalk(rest) && (time?.from ?? today) === today) return { intro: weekText(cal) };
  // "Which events are there" is about all that takes place, and not only about what has that word in its name or its text.
  // But something without a day that is called just so can be the list of them.
  const isEvent = (e) => isKind(e, { name: 'event' });
  const things = [...asked.kinds.map((k) => k.name), ...asked.others.map((o) => o.word)];
  const isAny = things.length > 0 && things.every((word) => means(word, 'event')) && (!!time || /\b(?:events|evenimente|eventuri)/.test(asked.text)) && !entries.some((e) => !e.when && means(kindOf(e).name, 'event'));
  const kinds = isAny ? [] : asked.kinds;
  // What is called just what is asked for: "meeting", and not "atlas/meeting". Of a verb nothing is: "programez" is no "program".
  const isBare = (e) => kinds.some((k) => !k.byVerb && (e.key === k.name || means(e.key, k.name)));
  // "The conference schedule" can be that of a subject, or of nothing that is saved.
  const missing = kinds.find((k) => k.named && !entries.some((e) => isKind(e, k)));
  const others = isAny ? [] : [...asked.others.map((o) => o.word), ...wordsOf(missing?.typed ?? '')];

  const subject = about.map((k) => esc(labelOf(k))).join(', ');
  // One word can be the name of two things, such as "rules" and "regulament": then the one that was typed is named.
  const likeTyped = (k) => sameWord(fold(k.typed), k.name) + fold(k.typed).startsWith(k.name.slice(0, 3));
  const saidOnce = kinds.filter((k, n) => !kinds.some((o, m) => o.typed === k.typed && (likeTyped(o) - likeTyped(k) || n - m) > 0));
  const kindNames = saidOnce.filter((k) => k !== missing || kinds.length === 1).map((k) => kindText(k, cal.lang)).join(` ${w.or} `);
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
  const isSeveral = /\b(?:and|si)\b/.test(asked.text);
  let found;
  let intro = '';
  let byDate = true;
  let from = time?.from ?? today;
  if (named) {
    found = ofKind(onSubject(mine));
    if (!found.length && ofKind(onSubject(entries)).length) return { intro: nothing(subject || kindNames) };
    // "The choir meeting and the trip": the trip is no meeting, and is asked about too.
    if (found.length && kinds.length && isSeveral) found.push(...mine.filter((e) => about.includes(e.key) && !found.some((f) => isAbout(f, [e.key]))));
    // "The registration for the trip" can be an entry of its own, beside that of the trip: its name has both. And "meeting"
    // alone does not say what it is about.
    if (!found.length && kinds.length) {
      const isAlone = (e) => !e.key.includes('-') && isBare(e);
      found = ofKind(mine).filter((e) => isAlone(e) || about.every((key) => key.split('-').every((p) => wordsOf(e.key).some((t) => means(p, t)))));
      if (found.some(isAlone) || (found.length && isSeveral)) found.push(...onSubject(mine));
    }
    const ofAll = isSeveral ? [] : found.filter((e) => kinds.every((k) => isKind(e, k))); // "the registration for the trip" has both names
    if (kinds.length > 1 && ofAll.length) found = ofAll;
    if (found.length && kinds.length) {
      // "the safety training": a word that is in the name of some of them. "the chemistry exam": in none.
      const closer = mentioning(found, others, labelOf).filter((e) => others.some((o) => wordsOf(`${e.key} ${labelOf(e.key)}`).some((t) => means(o, t) || sameWord(t, o))));
      const unknown = asked.others.find((o) => o.named && !PRICE.test(o.word));
      const saying = missing ? mentioning(found, wordsOf(missing.typed), labelOf) : []; // "the budget meeting": the text of one has the word
      if (closer.length || saying.length) found = closer.length ? closer : saying;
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
  } else if (isAny && !time) {
    found = mine.filter((e) => e.kind === 'event' || (!e.when && isEvent(e)));
  } else {
    // "Good morning" asks nothing, and "when is the morning one" does.
    found = isSmallTalk(others.join(' ')) && !/\b(?:cand|unde|when|where)\b/.test(asked.text) ? [] : mentioning(mine, others, labelOf);
    byDate = false; // by how well they fit
    if (!found.length && (time || groups.length || deadlines || hint)) {
      found = hinted(mine);
      byDate = true;
    }
  }

  if (deadlines && (!named || found.some((e) => e.kind === 'deadline'))) found = found.filter((e) => e.kind === 'deadline');
  const isPastAsked = PAST.test(asked.text);
  const known = isPastAsked ? found.filter((e) => !isPast(e, cal)) : ahead(found, cal);
  if (time) {
    const soon = during(found, time, cal);
    const then = soon.length || !time.later ? soon : during(found, time.later, cal);
    // What has no time at all, such as opening hours, is true at any time.
    const timeless = known.filter((e) => !e.when && (isAny ? isEvent(e) : isBare(e)));
    if (then.length) {
      if (then !== soon) from = time.later.from;
      found = [...then, ...timeless];
      byDate = true;
    } else {
      // Nothing at that time. What is known about the subject may still be the answer, or what is called just what is
      // asked for, or for "the report of last month" one that is still due.
      // "The fee" can be the one of a longer name, such as "taxa scolarizare".
      const meant = named ? [] : known.filter((e) => others.some((word) => means(word, headOf(kindOf(e).name))));
      if (meant.length) return find({ ...asked, about: meant.map((e) => e.key) }, entries, { kb, cal, labelOf });
      const always = named && !known.some((e) => e.when) ? known : timeless;
      const isClose = about.length || known.some(isBare) || (named && time.to < today && !isPastAsked);
      const asks = deadlines ? w.deadlines : hint ? kindText({ name: hint, typed: '' }, cal.lang) : place && esc(place);
      if (!always.length && (!isClose || !known.length)) return { intro: nothing(subject || kindNames || asks) };
      if (!always.length) intro ||= `${nothing(subject || kindNames)} ${w.known} ${subject || kindNames}:`;
      found = always.length ? always : known;
    }
  } else if (known.length) found = known;
  if (!kinds.length && hinted(found).length) found = hinted(found);
  if (place && there(found).length) found = there(found);
  else if (place && !about.length && kinds.length && !intro && !found.some((e) => fold(e.where ?? '').includes(place))) intro = `${w.nothing} ${w.about} ${esc(place)}. ${w.known} ${subject || kindNames}:`;
  if (!found.length) return named ? { intro: nothing(subject || kindNames) } : undefined;

  const fact = FACTS.find((f) => f.asked.test(asked.text) && !found.some((e) => f.isIn(saidIn(e))));
  // A fee is a thing of its own, so its name alone does not ask for the amount.
  const isFee = fact?.name === 'price' && found.some((e) => PRICE.test(e.key.replaceAll('-', ' ')));
  if (fact && !intro && (isFee ? !deadlines && HOW_MUCH.test(asked.text) : named)) intro = `${w[fact.name]}${named ? ` ${w.known} ${subject || kindNames}:` : ''}`;

  // Of all events, what is called one comes first, then what takes place on a day, and then every week. Without a day to
  // go by, what has the asked word itself in its name comes before what means the same.
  const rank = (e) => {
    if (isAny) return !e.when ? 3 : isEvent(e) ? 0 : e.when.every((s) => s.type === 'weekly') ? 2 : 1;
    return e.when ? 0 : kinds.some((k) => wordsOf(e.key).some((t) => sameWord(fold(k.typed), t))) ? 1 : 2;
  };
  if (byDate) found = byDay(found, from, cal).sort((x, y) => rank(x) - rank(y));
  // When not all can be shown, what is called just what is asked for is.
  const limit = time ? SHOWN_OF_A_DAY : SHOWN;
  if (byDate && found.length > limit) found.sort((x, y) => isBare(y) - isBare(x));
  return { intro, found, limit };
}
