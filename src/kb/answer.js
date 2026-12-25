import { b, bullet, esc, i, page } from '../core/format.js';
import { clausesOf, isEverything, isNamed, isNameless, isUsual, means, readQuestion, sameWord } from './asked.js';
import { addDays, dayOf, weekDates, weekdayOf, weekOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, spelled, USUAL_NAMES } from './label.js';
import { calendarText, dayText, excerpt, labeller, rangeText, slotText } from './present.js';
import { isAboutAsking, isSmallTalk, isSure, languageOf, WORDS } from './words.js';

/**
 * Answer a question from the knowledge base, in the language it was asked in and without a language model:
 * keep the entries that fit what it names, and print them as the admins recorded them. Nothing is inferred,
 * so an answer is never more certain than its source. What the base does not have is said first, before
 * anything that is only close.
 */

const SHOWN = 5; // entries in one answer; more than that no longer reads as an answer
const SHOWN_OF_A_DAY = 10; // but a day or a week is asked about to see all of it
const NAMED = 10; // names of those that are left out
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
  // "Training-ul" is the English word, and neither "lectura" nor "câmpul" is.
  if (lang === 'ro' && said && !names.ro.includes(said) && !new RegExp(`^${said}(?:-?(?:ul|ului|uri|urile|urilor))?$`, 'i').test(typed)) return quoted({ typed });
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
export function nextWeekly(slot, from, to, breaks) {
  for (let d = addDays(from, (slot.weekday - weekdayOf(from) + 7) % 7); d <= to; d = addDays(d, 7)) if (!breaks.some((x) => x.from <= d && d <= x.to)) return d;
  return undefined;
}

/** Whether a time of an entry is in the asked one. */
export function isIn(slot, time, entry, { weeks, breaks }) {
  if (time.week && slot.type === 'week' && slot.weekFrom <= (time.weekTo ?? time.week) && time.week <= slot.weekTo) return true;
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
export function isPast(entry, { weeks, today }) {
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

/** The order in which entries are kept: what takes place once, then what is every week, then what has no time. */
const often = (e) => (!e.when ? 2 : e.when.every((s) => s.type === 'weekly') ? 1 : 0);

/** Whether something is held more than once, or for several days, so that one of them can be left out. */
const isRepeated = (e) => e.when?.length > 1 || !!e.when?.some((s) => s.type === 'weekly' || s.dateTo);

/** The entries that take place every week, each with only those times, from Monday on. */
function everyWeek(entries) {
  const first = (e) => e.when.map((s) => `${s.weekday} ${s.start ?? ''}`).sort()[0];
  const weekly = entries.map((e) => ({ ...e, when: e.when?.filter((s) => s.type === 'weekly') })).filter((e) => e.when?.length);
  return weekly.sort((x, y) => (first(x) > first(y)) - (first(x) < first(y)));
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

/**
 * @param {{ alone: boolean, sure?: boolean, time?: object, inWeek?: boolean }} asked  `sure`: whether the question is how
 *   certain it is. `time`: the one that was asked about. `inWeek`: whether the question is in which week it is.
 */
function entryText(entry, cal, labelOf, { alone, sure, time, inWeek }) {
  const w = WORDS[cal.lang];
  const isOff = entry.status === 'cancelled';
  const isOpen = !isOff && entry.certainty === 'tentative';
  // Beside the name, or whoever reads in a hurry passes on what is not certain.
  const state = `${isOff ? ` - ${w.cancelled}` : isOpen ? ` - ${w.tentative}` : ''}${!isOff && isPast(entry, cal) ? ` (${w.past})` : ''}`;
  const out = [`${b(esc(labelOf(entry.key)))}${state}`];
  /** The day that "every Thursday" begins again, when the next one is in a break. A note can say that this day is left out too. */
  const next = (s) => {
    const day = s.type === 'weekly' && (!time || time.weekday) && !isOff && nextWeekly(s, cal.today, entry.until ?? addDays(cal.today, 365), cal.breaks);
    return day && day > addDays(cal.today, 6) && !entry.note ? `, ${w.next} ${dayText(day, cal)}` : '';
  };
  const weekText = (s) => {
    const n = inWeek && s.type === 'at' && weekOf(s.date, cal.weeks);
    return n ? ` (${w.week[0]} ${n})` : '';
  };
  const times = entry.when?.map((s) => `${slotText(s, cal)}${weekText(s)}${next(s)}`);
  if (times) out.push(`${entry.kind === 'deadline' ? w.due : w.when}:${times.length > 1 ? `\n${bullet(times)}` : ` ${times[0]}`}`);
  if (entry.until && !entry.when?.some((s) => s.type !== 'weekly')) out.push(`${w.until}: ${dayText(entry.until, cal)}`); // what has a date ends with it
  if (entry.note) out.push(i(esc(entry.note))); // it can say that one of those days is left out
  if (entry.where) out.push(`${w.where}: ${esc(entry.where)}`);
  if (entry.groups?.length) out.push(`${w.for}: ${w.group[entry.groups.length > 1 ? 1 : 0]} ${entry.groups.join(', ')}`);
  if (entry.points !== undefined) out.push(`${w.points}: ${entry.points}`);
  if (entry.text) out.push(esc(alone ? entry.text : excerpt(entry.text)));
  for (const u of entry.urls ?? []) out.push(u.label ? `${esc(u.label)}: ${u.url}` : u.url);
  out.push(i(`${sure && !isOff && !isOpen ? w.confirmed : ''}${w.updated} ${dayText(dayOf(entry.at), cal)}`));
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

/** "In what week is the exam?", "în ce săptămână e examenul?". */
const IN_WEEK = /\b(?:what|which|ce|care|a cata) (?:week|sapt)/;

/** "When is week 13?", "ce înseamnă săptămâna 13?": its days, and not what it has. */
const WEEK_DAYS = /^(?:(?:cand|when) (?:e|este|is|incepe|does|begins|starts)|ce (?:e|este|inseamna)|what (?:is|does)) (?:the )?(?:week|sapt(?:amana)?)(?: a)? \d{1,2}(?:-a)?(?: (?:mean|begin|start))?\W*$/;
/** "How are the weeks numbered?", "ce săptămâni sunt?". */
const ALL_WEEKS = /\b(?:cum|how)\b.*\b(?:numerota\w*|numara\w*|numbered|number|count\w*)\b.*|^(?:ce|care|which|what) (?:sunt )?(?:sapt|week)\w*(?: (?:sunt|are|there|avem|do|we|have))*\W*$/;

const WHICH_WEEK = /\b(?:(?:what|which) week (?:is (?:it|this)(?! (?:in|next|going))|it is|are we(?! (?:off|out|next|going)))|(?:ce|cata) sapt(?:amana)? suntem|(?<!\bin )(?:ce|cata) sapt(?:amana)? (?:e|este|avem)(?! urmato))\b/;

const capital = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** The days that a question was read to be about: "next week" does not say which they are. */
function daysText({ from, to, week, weekTo = week, weekday, after }, found, cal) {
  if (after) return capital(`${WORDS[cal.lang].after} ${dayText(after, cal)}`);
  // "On Fridays" is every one of them, unless only something on the next one was found.
  if (weekday && found.some((e) => e.when.some((s) => s.type === 'weekly'))) return slotText({ type: 'weekly', weekday }, cal).replace(/^./, (first) => first.toUpperCase());
  const slot = week ? { type: 'week', weekFrom: week, weekTo } : { type: 'at', date: from, dateTo: to > from ? to : undefined };
  return `${WORDS[cal.lang].for} ${slotText(slot, cal)}`;
}

/** Fewer days than those of a question, as an example of how to ask about them; '' for one day. */
function fewer({ from, to }, { today, lang }) {
  const first = from < today && today <= to ? today : from;
  if (first === to) return '';
  const days = { today: first, lang }; // without the year
  return `${lang === 'ro' ? 'pe ' : ''}${addDays(first, 6) < to ? rangeText(first, addDays(first, 6), days) : dayText(first, days)}`;
}

/** Whether all the days of a time are in a break. */
const isFree = ({ from, to }, { breaks }) => breaks.some((x) => x.from <= from && to <= x.to);

/** The numbered week that today is in, or the next one. */
function weekText(cal) {
  const text = (n) => slotText({ type: 'week', weekFrom: n, weekTo: n }, cal);
  const n = weekOf(cal.today, cal.weeks);
  const next = cal.weeks.find((x) => x.monday > cal.today);
  const monday = addDays(cal.today, 1 - weekdayOf(cal.today));
  return n ? WORDS[cal.lang].isWeek(text(n)) : WORDS[cal.lang].noWeek(next && text(next.n), isFree({ from: monday, to: addDays(monday, 4) }, cal));
}

/** A break, as something that is, will be or was. */
const pauseText = (x, cal) => WORDS[cal.lang].pause(rangeText(x.from, x.to, cal), x.to < cal.today);

const WHERE = /\b(?:unde|where|(?:what|which) rooms?|ce sal[ai])\b/;

/** "Ce nu e confirmat?", "is anything still uncertain?". */
const NOT_SURE = /\b(?:ce|ceva|care|what|which|anything|something)\b.*\b(?:(?:nu|not)\b.*\b(?:confirmat\w*|sigur\w*|confirmed|certain|sure)|neconfirmat\w*|nesigur\w*|unconfirmed|uncertain|tentative)\b/;

/** "Ce e anulat?", "is anything cancelled this week?". */
const OFF = /\b(?:ce|ceva|care|what|which|anything|something)\b.*\b(?:anulat\w*|cancell?ed)\b|\b(?:anulat\w*|cancell?ed)\b.*\b(?:ceva|anything|something)\b/;

/** "And for group 102?" goes on from a question before it. */
const GOES_ON = /^(?:si|and|iar|dar|but)\b(?!.*\b(?:ce|cand|unde|cine|cum|avem|are|what|when|where|who|how|is|has|have)\b)/;

/** What people call the breaks between the numbered weeks. */
const BREAK = /^(?:pauz(?:a|e|ei|ele|elor)|vacant\w*|breaks?|holidays?|vacations?)$/;
const LONG = /^(?:long|dureaz\w*)$/; // "how long is the break?"
const SEASON = /^(?:iarna|iernii|primavar\w*|vara|verii|toamn\w*|craciun\w*|paste\w*|winter|spring|summer|autumn|christmas|easter|curs\w*|course\w*|class\w*)$/;

const A_DAY = /\b(?:lun(?:i|ea)|mart(?:i|ea)|miercur(?:i|ea)|joi|joia|viner(?:i|ea)|sambata|duminica|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b/;
/** Whether an entry can say when: with a time, with its last day, or in words. */
const isDated = (_, e) => !!(e.when || e.until || e.text || e.note);

/** What a question asks for that an entry can only hold in its text. */
const FACTS = [
  { asked: /\b(?:cine|cui|who|whom)\b/, name: 'person', isIn: (said) => said !== '' },
  { asked: PRICE, name: 'price', isIn: (said) => PRICE.test(said) || /\b(?:lei|ron|euro?|gratis|gratuit\w*|free)\b/.test(said) },
  { asked: WHERE, name: 'place', isIn: (_, e) => !!(e.where || e.text || e.urls?.length) }, // a text or a link can say it
  { asked: /\b(?:deadline\w*|due|termen\w*|data limita|pana cand|until when|by when)\b/, name: 'deadline', isIn: isDated },
  { asked: /\b(?:(?:what|which) (?:day|date|time)|ce (?:zi|data|ora)|care zi)\b/, name: 'day', isIn: (said, e) => !e.when?.every((s) => s.type === 'week') || A_DAY.test(said) },
  { asked: /\b(?:what time|at what hour|ce ora)\b/, name: 'hour', isIn: (said, e) => !e.when || e.when.some((s) => s.start || s.type === 'tbd') || /\d|\b(?:noon|midday|midnight|pranz\w*|amiaza|miezul)\b/.test(said) },
  { asked: /^(?:(?:si|and|dar|but|ok|pai) )?(?:cand|when)\b/, name: 'date', isIn: isDated },
  { asked: /\b(?:punct(?:e|aj|ajul)|points)\b/, name: 'score', isIn: (_, e) => e.points !== undefined || !!(e.text || e.note) },
];

/**
 * The questions in a message, as readQuestion gives them. Two questions are read apart when each names something,
 * and a second one without a subject is about the subject of the first. When the sentence that asks names nothing,
 * the rest of the message says what it is about.
 */
function questionsIn(message, read, entries, today) {
  const names = (q) => q.about.length > 0 || q.kinds.length > 0 || q.hint === 'contact' || WHICH_WEEK.test(q.text);
  const asks = (q) => names(q) || (!!q.time && q.others.some((o) => o.isUnknown)); // "is the canteen open tomorrow"
  const texts = [];
  for (const clause of clausesOf(message).slice(0, ASKED_AT_ONCE)) {
    const last = texts.at(-1);
    if (last !== undefined && !(asks(read(last)) && asks(read(clause)))) texts[texts.length - 1] = `${last} ${clause}`;
    else texts.push(clause);
  }
  const whole = read(message);
  const questions = texts.map(read);
  if (questions.length === 1 && !asks(questions[0])) {
    // "I was away last week. Who has the key?" is not about that week, and "I was away last week. What did I miss?" is.
    const isOnlyTold = whole.time?.to < today && !HAPPENED.test(questions[0].text);
    // Nor is "I was at the dentist last week. What did I miss?" about the dentist.
    const others = whole.others.map((o) => ({ ...o, isUnknown: questions[0].others.some((q) => q.isUnknown && q.word === o.word) }));
    if (!names(whole)) return [{ ...whole, others, time: questions[0].time ?? (isOnlyTold ? undefined : whole.time) }];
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
 * @param {{ today: string, lang?: import('./words.js').Lang, isAside?: boolean }} opts  `lang`: of the answer, or the
 *   one the question shows. `isAside`: something was said already, so that nothing is saved about it is not worth a line.
 * @returns {string | undefined}  undefined when the question names nothing the base knows.
 */
export function answer(question, kb, { today, lang, isAside = false }) {
  const said = question.slice(0, ASKED).replace(/(?<!\p{L})(s[aă]pt|nr|gr)\.(?= )/giu, '$1'); // or the sentence would end there
  const cal = { ...kb.calendar(), today, lang: lang ?? languageOf(said) };
  const labelOf = labeller(kb);
  const entries = current(kb, today);
  const subjects = new Set(kb.nodes().filter((n) => n.key.includes('/')).map((n) => n.key.split('/')[0]));
  const heads = entries.map((e) => ({ key: e.key, name: kindOf(e).name, head: headOf(kindOf(e).name) }));
  // "Meeting" with nothing under it, next to "atlas/meeting", is one more meeting and no subject. The word asks for all of them.
  // Only a usual name does so by its meaning: "harta" (a map) has the letters of "hartie" (a paper), and is none.
  const isLike = (form, e) => e.name === form.replaceAll(' ', '-') || (USUAL_NAMES.has(form) && means(e.head, form));
  const isThing = ({ form, key }) => !subjects.has(key) && (means(form, 'event') || heads.some((e) => e.key !== key && isLike(form, e)));
  const known = { today, names: namesOf(kb), isThing, ...thingsIn(entries) };
  const parts = questionsIn(said, (text) => readQuestion(text, known), entries, today).map((q) => afterBreak(q, cal)).map((asked) => withBreaks(asked, find(asked, entries, { kb, cal, labelOf, isAside }), cal));
  if (isAside && !parts.some((p) => p?.found?.length)) return undefined;
  const shown = new Set();
  const out = parts.filter(Boolean).flatMap(({ intro, found = [], limit, sure, time, inWeek, day = '' }) => {
    const news = found.filter((e) => !shown.has(e.lineage)).slice(0, limit);
    for (const e of news) shown.add(e.lineage);
    const all = parts.reduce((n, p) => n + (p?.found?.length ?? 0), 0);
    const days = time?.from ? fewer(time, cal) : limit === SHOWN_OF_A_DAY ? day : undefined;
    // Without days to choose from, only a name leads to one of the others, and whoever asks may not know what they are called.
    const others = new Set(found.filter((e) => !shown.has(e.lineage)).map((e) => esc(labelOf(e.key))));
    const isMore = found.length > limit && (days !== undefined || others.size > 0); // an answer before this one can have had the rest
    return [intro, ...news.map((e) => entryText(e, cal, labelOf, { alone: all === 1, sure, time, inWeek })), isMore && i(WORDS[cal.lang].some(limit, found.length, days, page([...others], { limit: NAMED })))];
  });
  return out.filter(Boolean).join('\n\n') || undefined;
}

/** Whether a question is about a holiday and nothing else. */
function isOfBreak({ about, kinds, others }) {
  const words = [...kinds.map((k) => fold(k.typed)), ...others.map((o) => o.word)];
  return !about.length && words.some((word) => BREAK.test(word)) && words.every((word) => [BREAK, SEASON, LONG].some((re) => re.test(word)) || isEverything(word));
}

/** "What do we have after the holiday?" is about the week that follows it. */
function afterBreak(asked, cal) {
  const pause = !asked.time && isOfBreak(asked) && /\b(?:after|dupa) (?:\w+ ){0,2}(?:pauz|vacant|break|holiday|vacation)/.test(asked.text) && cal.breaks.find((x) => x.to >= cal.today);
  return pause ? { ...asked, kinds: [], others: [], time: { from: addDays(pause.to, 1), to: addDays(pause.to, 7) } } : asked;
}

/** The answer to "when is the holiday?" has the breaks between the numbered weeks, before what is saved about one. */
function withBreaks(asked, found, cal) {
  const { time } = asked;
  const pauses = isOfBreak(asked) ? cal.breaks.filter((x) => (time?.from ? x.from <= time.to && time.from <= x.to : x.to >= cal.today)) : [];
  if (!pauses.length) return found;
  const text = pauses.map((x) => pauseText(x, cal)).join('\n');
  return found?.found?.length ? { ...found, intro: [text, found.intro].filter(Boolean).join('\n\n') } : { intro: text };
}

/** Whether a word can be said back as it was typed. A long one could be a message of its own. */
const isShort = ({ typed }) => typed.length <= 30;
/** A word that means nothing to Jarvis stands in quotes: it is as it was typed, in any form, as in "programul cantinei". */
const quoted = ({ typed }) => `"${esc(typed)}"`;

/**
 * Whether a question is when or where the thing with this name is, and what stands after it only says which one:
 * "when is the retake of the physics exam?", "când e restanța la fizică?". The time of the exam would look like that of
 * the retake. In Romanian the name has its article then: "când e mutat la fizică" is about something else.
 */
const isAskedFor = ({ word, typed }, text) =>
  !/^(?:loc|adres|address|venue|open|clos|deschi|inchi)/.test(word) &&
  (new RegExp(`\\b(?:when|where)(?:.s| is| are| was| were| will)? (?:the|our|my) ${word} (?:of|for|at|from|in|on)\\b`).test(text) ||
    (/(?:a|ul|ele|ile|ii)$/i.test(typed) && new RegExp(`\\b(?:cand|unde) (?:e|este|sunt|era|erau|va fi|vor fi|(?:are|au) loc|incepe|incep|se \\w+) ${word} (?:la|de|din|pentru|al|a|ale|cu)\\b`).test(text)));

/** What an answer shows without the word for it: "unde e linkul pentru decont?", "când e depunerea la burse?". */
const SHOWN_AS = [
  [/^link/, (e) => e.urls?.length > 0],
  [/^(?:preda|depun|trimit|inscri|submi|deliver|regist|limit|scaden)/, (e) => e.kind === 'deadline'], // the end of it, and what people do until then
  [/^(?:times|ore)$/, (e) => !!e.when],
  [/^(?:status|stare)/, () => true],
];
const isShown = (word, found) => SHOWN_AS.some(([asked, has]) => asked.test(word) && found.some(has));

/** The entries that answer one question, and what has to be said before them; undefined when it names nothing known. */
function find(asked, entries, { kb, cal, labelOf, isAside }) {
  const { weeks, today } = cal;
  const w = WORDS[cal.lang];
  const { about, groups, deadlines, hint, place } = asked;
  const placeName = place && esc(entries.find((e) => fold(e.where ?? '') === place).where); // as it is saved
  const isOnlyTold = asked.time?.to < today && TOLD.test(asked.text) && TO_COME.test(asked.text);
  // "Vinerea" is every Friday, and "vinerea asta" only the next one.
  const isThis = /\b(?:lunea|martea|miercurea|joia|vinerea) (?:asta|aceasta|viitoare|urmatoare|care vine)\b/.test(asked.text);
  const given = isOnlyTold ? undefined : asked.time?.week ? { ...asked.time, ...weekDates(asked.time.week, weeks), ...(asked.time.weekTo && asked.time.week <= weeks.length && { to: weekDates(Math.min(asked.time.weekTo, weeks.length), weeks).to }) } : isThis && asked.time ? { ...asked.time, weekday: undefined } : asked.time;
  const time = given?.upTo && given.to > today ? { from: today, to: given.to } : given;
  // "In which week is the exam" is about the exam.
  const rest = asked.text.replace(/\b(?:week|sapt(?:amana)?|today|azi|astazi|stie cineva|stiu)\b/g, '');
  if (WHICH_WEEK.test(asked.text) && isSmallTalk(rest) && (time?.from ?? today) === today) return { intro: weekText(cal) };
  if (time?.week && time.from && WEEK_DAYS.test(asked.text)) return { intro: `${capital(slotText({ type: 'week', weekFrom: time.week, weekTo: time.week }, cal))}. ${w.hasWeek(time.week)}` };
  if (weeks.length && ALL_WEEKS.test(asked.text) && /\b(?:sapt|week)/.test(asked.text)) return { intro: `${capital(calendarText(cal, cal))}.` };
  // "Which events are there" is about all that takes place, and not only about what has that word in its name or its text.
  // But something without a day that is called just so can be the list of them.
  const isEvent = (e) => isKind(e, { name: 'event' });
  if (/\b(?:means?|inseamna)\b/.test(asked.text) && /confirm/.test(asked.text)) return { intro: w.meaning }; // the words under an answer
  const isOfAll = !about.length && !asked.kinds.length && !asked.others.some((o) => o.isUnknown);
  const theirs = () => byDay(ahead(groups.length ? forGroups(entries, groups) : entries, cal), today, cal);
  const whose = groups.length ? ` ${w.during} ${w.group[groups.length > 1 ? 1 : 0]} ${groups.join(', ')}` : '';
  if (NOT_SURE.test(asked.text) && isOfAll) {
    const open = theirs().filter((e) => e.certainty === 'tentative' && e.status !== 'cancelled');
    return { intro: open.length ? '' : w.allSure(whose), found: open, limit: SHOWN_OF_A_DAY };
  }
  if (OFF.test(asked.text) && isOfAll) {
    const isComing = time?.from && time.to >= today; // "was anything cancelled yesterday" is about when it was done
    const within = (found) => (isComing ? during(found, time, cal) : found);
    const off = within(theirs().filter((e) => e.status === 'cancelled'));
    // One day of something that is held more than once is cancelled by its note.
    const noted = within(theirs().filter((e) => e.status !== 'cancelled' && e.note && isRepeated(e)));
    const days = isComing ? ` ${whose ? w.on : w.during} ${rangeText(time.from, time.to, cal)}` : '';
    const pause = isComing && cal.breaks.find((x) => x.from <= time.from && time.to <= x.to);
    const none = off.length ? '' : `${w.allOn(`${whose}${days}`)}${pause ? ` ${pauseText(pause, cal)}` : ''}`;
    return { intro: [none, noted.length ? w.notes : ''].filter(Boolean).join(' '), found: [...off, ...noted], limit: SHOWN_OF_A_DAY };
  }
  const things = [...asked.kinds.map((k) => k.name), ...asked.others.map((o) => o.word)];
  const isAny = things.some((word) => means(word, 'event')) && things.every((word) => isEverything(word) || isSure(word)) && (!!time || /\b(?:events|evenimente|eventuri)/.test(asked.text)) && !entries.some((e) => !e.when && means(kindOf(e).name, 'event'));
  const kinds = isAny ? [] : asked.kinds;
  // What is called just what is asked for: "meeting", and not "atlas/meeting". Of a verb nothing is: "programez" is no "program".
  const isBare = (e) => kinds.some((k) => !k.byVerb && (e.key === k.name || means(e.key, k.name)));
  // "The conference schedule" can be that of a subject, or of nothing that is saved.
  const missing = kinds.find((k) => k.named && !entries.some((e) => isKind(e, k)));
  const others = isAny ? [] : [...asked.others.map((o) => o.word), ...wordsOf(missing?.typed ?? '')];
  const unsaved = asked.others.find((o) => o.isUnknown);
  const sure = wordsOf(asked.text).some(isSure);
  // "At school" and "in which room" choose nothing among what a day has.
  const isIdle = (word) => isSure(word) || (!!time && (isEverything(word) || (WHERE.test(asked.text) && means(word, 'room'))));
  // "And the room?" goes on from a question before it, and is not about all that has a room.
  const words = others.every((word) => isSure(word) || means(word, 'room')) ? [] : others.filter((word) => !isIdle(word));

  const subject = about.map((k) => esc(labelOf(k))).join(', ');
  // One word can be the name of two things, such as "rules" and "regulament": then the one that was typed is named.
  const likeTyped = (k) => sameWord(fold(k.typed), k.name) + fold(k.typed).startsWith(k.name.slice(0, 3));
  const saidOnce = kinds.filter((k, n) => !kinds.some((o, m) => o.typed === k.typed && (likeTyped(o) - likeTyped(k) || n - m) > 0));
  const kindNames = saidOnce.filter((k) => k !== missing || kinds.length === 1).map((k) => kindText(k, cal.lang)).join(` ${w.or} `);
  const nothing = (what) => {
    const when = time && (time.after ? dayText(time.after, cal) : time.from ? rangeText(time.from, time.to, cal) : `${w.week[0]} ${time.week}`);
    // A break can be the reason that nothing takes place, and does not move what is due.
    const pauses = time?.from && !time.after && !deadlines ? cal.breaks.filter((x) => x.from <= time.to && time.from <= x.to) : [];
    const on = time?.after ? w.after : !whose ? w.during : time?.from ? w.on : w.in; // "for group 101 on 7 January", and not "for" twice
    return `${w.nothing}${what ? ` ${w.about} ${what}` : ''}${whose}${when ? ` ${on} ${when}` : ''}.${pauses.map((x) => ` ${pauseText(x, cal)}`).join('')}`;
  };
  const onSubject = (list) => (about.length ? list.filter((e) => isAbout(e, about)) : list);
  const ofKind = (list) => (kinds.length ? list.filter((e) => kinds.some((k) => isKind(e, k))) : list);
  const there = (list) => list.filter((e) => fold(e.where ?? '') === place);
  const hinted = (list) => (hint ? list.filter((e) => isKind(e, { name: hint })) : list);

  const mine = groups.length ? forGroups(entries, groups) : entries;
  const named = about.length > 0 || kinds.length > 0;
  // A timetable is all that takes place every week, unless something that is saved is called so. "Program" can also be when an office is open.
  const isTimetable = (k) => k.name === 'schedule' && (/^(?:orar|timetable)/.test(fold(k.typed)) || groups.length > 0 || /\b(?:(?:weekly|my|our) schedule|programul (?:meu|nostru|saptamanal))\b/.test(asked.text));
  const isCalledSo = (e) => (about.length ? isAbout(e, about) && isKind(e, { name: 'schedule' }) : /\b(?:orar|timetable|schedule)/.test(kindOf(e).name));
  if (kinds.some(isTimetable) && !entries.some(isCalledSo) && !asked.others.some((o) => o.isUnknown || (o.named && !isEverything(o.word)))) {
    const ofWhat = kinds.filter((k) => k.name !== 'schedule');
    if (time) return find({ ...asked, kinds: ofWhat }, entries, { kb, cal, labelOf });
    const weekly = everyWeek(onSubject(place ? there(mine) : mine).filter((e) => !ofWhat.length || ofWhat.some((k) => isKind(e, k))));
    const next = weekly[SHOWN_OF_A_DAY]; // the first that does not fit
    const day = next && `${slotText({ type: 'weekly', weekday: Math.min(...next.when.map((s) => s.weekday)) }, cal)}${whose}`;
    if (weekly.length) return { intro: w.everyWeek, found: weekly, limit: SHOWN_OF_A_DAY, sure, day };
  }
  // "What is the plan for tomorrow?" is about all that the day has. What is called so and has no day, such as the hours of an office, comes after it.
  const plans = kinds.length && kinds.every((k) => ['plan', 'schedule'].includes(k.name)) ? ofKind(mine) : undefined;
  if (time && plans && !about.length && !others.length && !deadlines && !place && !plans.some((e) => e.when || isBare(e))) {
    const day = find({ ...asked, kinds: [] }, entries, { kb, cal, labelOf });
    if (!plans.length) return day;
    return { ...day, intro: day.found ? day.intro : `${day.intro} ${w.known} ${kindNames}:`, found: [...(day.found ?? []), ...plans], limit: SHOWN_OF_A_DAY };
  }
  const isSeveral = /\b(?:and|si)\b/.test(asked.text);
  let found;
  let intro = '';
  let byDate = true;
  let from = time?.from ?? today;
  let on = time; // when what is shown takes place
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
      const unknown = asked.others.find((o) => o.named && !PRICE.test(o.word) && !/^grup/.test(o.word)); // "examenul grupei mele" names no subject
      const saying = missing ? mentioning(found, wordsOf(missing.typed), labelOf) : []; // "the budget meeting": the text of one has the word
      if (closer.length || saying.length) found = closer.length ? closer : saying;
      else if (missing) intro = `${w.nothing} ${w.about} ${kindText(missing, cal.lang)}. ${w.known} ${kindNames}:`;
      else if (unknown && !about.length && !mentioning(found, [unknown.word], labelOf).length) intro = `${w.nothing} ${w.about} ${quoted(unknown)}. ${w.known} ${kindNames}:`;
    }
    if (!found.length && kinds.length) {
      found = mentioning(onSubject(mine), kinds.filter((k) => !k.number).flatMap((k) => wordsOf(k.typed)), labelOf);
      if (!found.length) {
        found = about.length ? onSubject(mine) : [];
        const isDue = kinds.some((k) => k.name === 'homework') && entries.some((e) => e.kind === 'deadline' && e.status !== 'cancelled' && !isPast(e, cal));
        intro = `${w.nothing} ${w.about} ${kindNames}.${isDue ? ` ${w.homework}` : ''}${found.length ? ` ${w.known} ${subject}:` : ''}`;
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
    found = isSmallTalk(words.join(' ')) && !/\b(?:cand|unde|when|where)\b/.test(asked.text) ? [] : mentioning(mine, words, labelOf);
    byDate = false; // by how well they fit
    // All that a day has would look like an answer about the canteen.
    if (!found.length && unsaved && (time ? !hint : wordsOf(asked.text).length === 1)) return isShort(unsaved) ? { intro: `${w.nothing} ${w.about} ${quoted(unsaved)}.` } : undefined;
    if (!found.length && (time || groups.length || deadlines || hint)) {
      found = hinted(mine);
      byDate = true;
      // "The opening hours of the canteen", when only those of another place are saved.
      const of = deadlines ? w.deadlines : hint === 'schedule' && kindText({ name: hint, typed: '' }, cal.lang);
      if (of && unsaved && isShort(unsaved)) intro = `${w.nothing} ${w.about} ${quoted(unsaved)}. ${w.known} ${of}:`;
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
      if (!named && !place && !hint && byDate) {
        const asksOn = then === soon ? time : time.later;
        const pause = !deadlines && !asksOn.weekday && asksOn.from && isFree(asksOn, cal) && cal.breaks.find((x) => x.from <= asksOn.from && asksOn.to <= x.to);
        intro = `${GOES_ON.test(asked.text) ? `${w.forgot} ` : ''}${pause ? `${pauseText(pause, cal)} ` : ''}${daysText(asksOn, then, cal)}:`;
      }
      found = [...then, ...timeless];
      byDate = true;
    } else {
      // Nothing at that time. What is known about the subject may still be the answer, or what is called just what is
      // asked for, or for "the report of last month" one that is still due.
      // "The fee" can be the one of a longer name, such as "taxa scolarizare".
      const meant = named ? [] : known.filter((e) => others.some((word) => means(word, headOf(kindOf(e).name))));
      if (meant.length) return find({ ...asked, about: meant.map((e) => e.key) }, entries, { kb, cal, labelOf });
      // A word from a name or a place is what the question is about. One that only a text has is not: "what is important tomorrow".
      const isName = (o) => words.includes(o.word) && known.some((e) => wordsOf(`${labelOf(e.key)} ${e.where ?? ''}`).some((t) => means(o.word, t) || sameWord(t, o.word)));
      const word = unsaved ?? asked.others.find(isName);
      if (!byDate && !word) return find({ ...asked, others: [] }, entries, { kb, cal, labelOf });
      const always = (named || !byDate) && !known.some((e) => e.when) ? known : timeless;
      const isClose = about.length || known.some(isBare) || (named && time.to < today && !isPastAsked);
      const asks = deadlines ? w.deadlines : hint ? kindText({ name: hint, typed: '' }, cal.lang) : placeName;
      if (!always.length && (!isClose || !known.length)) return { intro: nothing(subject || kindNames || asks || (word && isShort(word) && quoted(word))) };
      if (!always.length) {
        intro ||= `${nothing(subject || kindNames)} ${w.known} ${subject || kindNames}:`;
        on = undefined; // at another time
      }
      found = always.length ? always : known;
    }
  } else if (known.length) {
    found = known;
    const isOfGroup = groups.length > 0 && !named && !place && !deadlines && !hint && byDate;
    if (isOfGroup && !intro) intro = `${GOES_ON.test(asked.text) ? `${w.forgot} ` : ''}${w.for} ${w.group[groups.length > 1 ? 1 : 0]} ${groups.join(', ')}:`;
  }
  if (!kinds.length && hinted(found).length) found = hinted(found);
  if (place && there(found).length) found = there(found);
  else if (place && !about.length && kinds.length && !intro && !found.some((e) => fold(e.where ?? '').includes(place))) intro = `${w.nothing} ${w.about} ${placeName}. ${w.known} ${subject || kindNames}:`;
  if (!found.length) return named ? { intro: nothing(subject || kindNames) } : undefined;

  // Who to tell has been said when something else was asked for with it: "whom do I tell that the room is wrong?".
  const fact = FACTS.find((f) => f.asked.test(asked.text) && !(isAside && f.name === 'person') && !found.some((e) => f.isIn(saidIn(e), e)));
  // A fee is a thing of its own, so its name alone does not ask for the amount.
  const isFee = fact?.name === 'price' && found.some((e) => PRICE.test(e.key.replaceAll('-', ' ')));
  if (fact && !intro && (isFee ? !deadlines && HOW_MUCH.test(asked.text) : named)) intro = `${w[fact.name]}${named ? ` ${w.known} ${subject || kindNames}:` : ''}`;
  // "What documents does the scholarship need?", when nothing about it says a word of them.
  const isSaidThere = found.some((e) => e.text || e.note); // maybe in other words
  const isWhat = ({ word }) => !isSaidThere && !/^(?:punct|point)/.test(word) && new RegExp(`\\b(?:ce|what|which|cat[ei]|how many) ${word}\\b`).test(asked.text);
  const thing = named && !intro && asked.others.find((o) => isShort(o) && !isAboutAsking(o.word) && !isEverything(o.word) && !isNameless(o.word) && !means(o.word, 'room') && !isShown(o.word, found) && (isWhat(o) || isAskedFor(o, asked.text)));
  if (thing && !mentioning(found, [thing.word], labelOf).length) intro = `${w.nothing} ${w.about} ${quoted(thing)}. ${w.known} ${subject || kindNames}:`;

  // Of all events, what is called one comes first, then what takes place on a day, and then every week. Without a day to
  // go by, what has the asked word itself in its name comes before what means the same.
  const rank = (e) => {
    if (isAny) return e.when && isEvent(e) ? 0 : 1 + often(e);
    return e.when ? 0 : kinds.some((k) => wordsOf(e.key).some((t) => sameWord(fold(k.typed), t))) ? 1 : 2;
  };
  if (byDate) found = byDay(found, from, cal).sort((x, y) => rank(x) - rank(y));
  // When not all can be shown, what is called just what is asked for is, then what is for the group, and then what takes place once.
  const limit = time ? SHOWN_OF_A_DAY : SHOWN;
  if (byDate && found.length > limit) {
    const isTheirs = (e) => groups.length > 0 && !!(e.groups ?? e.when?.find((s) => s.groups)); // and not for everybody
    const kept = [...found].sort((x, y) => isBare(y) - isBare(x) || isTheirs(y) - isTheirs(x) || often(x) - often(y)).slice(0, limit);
    found.sort((x, y) => isBare(y) - isBare(x) || kept.includes(y) - kept.includes(x));
  }
  return { intro, found, limit, sure, time: on, inWeek: IN_WEEK.test(asked.text) };
}
