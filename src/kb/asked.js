import { addDays, isDate, weekdayOf } from './calendar.js';
import { fold } from './fold.js';
import { isEverydayWord, KINDS, OTHER_WORDS } from './label.js';
import { MONTHS, nearDate, WEEKDAYS } from './when.js';
import { isQuestionWord, isSure, languageOf, SMALL_TALK, SMALL_WORDS, TIMES } from './words.js';

/**
 * What a question asks for, read from its words: a time, groups, the names of subjects, the kinds of thing,
 * and the words that are none of these. Every word is used once, so the 25 of "exam 25 January" is a day and
 * not the number of an exam.
 */

const ENDINGS = new Set(
  ('a e i u o s es l ul ului le lui lor ii ei iei ea ia ele elor ile ilor iile iilor uri urile urilor iu iul iului iuri iurile iurilor ' +
    'ua uei uele').split(' '),
);

/** Romanian plurals change the last vowel: raport, rapoarte. */
const evenVowels = (w) => w.replaceAll('oa', 'o');

/** The part of a word its endings do not change: "factura" and "facturile" share "factur", "eseu" and "eseul" "ese". */
const stem = (w) => w.slice(0, Math.max(3, w.replace(/[ieau]+$/, '').length));

/** Whether `word` is `name` or an inflected form of it. */
export function sameWord(word, name) {
  if (word === name) return true;
  if (word[0] !== name[0] || /\d/.test(name)) return false; // the first letter settles most of them quickly
  const w = evenVowels(word);
  if (w.endsWith('es') && !w.startsWith(evenVowels(name))) return false; // "classes" is a form of "class", but "sales" is none of "sala"
  return [stem(name), name].map(evenVowels).some((s) => s.length >= 3 && w.startsWith(s) && (w === s || ENDINGS.has(w.slice(s.length)))); // "raportul", "voleiul"
}

const SAME = [...KINDS, ...OTHER_WORDS].map(({ en, ro }) => [...en, ...ro]);
const meanings = new Map(); // by name; every word of a question is compared with every name

/** The words that mean the same as `name`, itself included: the usual names have one in each language. */
function meaningsOf(name) {
  if (!meanings.has(name)) {
    if (meanings.size >= 20_000) meanings.clear(); // the words of the questions are kept too, and would fill the memory in time
    meanings.set(name, [name, ...(SAME.find((names) => names.some((n) => sameWord(name, n))) ?? [])]);
  }
  return meanings.get(name);
}

/**
 * Whether two words are the same name in the two languages, as "holiday" and "vacanta". Two words of one language are
 * two things: "card" and "legitimatie".
 */
export const isTranslation = (a, b) => [...KINDS, ...OTHER_WORDS].some(({ en, ro }) => {
  const isOnlyIn = (names, others, word) => names.some((n) => sameWord(word, n)) && !others.some((n) => sameWord(word, n));
  return (isOnlyIn(en, ro, a) && isOnlyIn(ro, en, b)) || (isOnlyIn(ro, en, a) && isOnlyIn(en, ro, b));
});

/** Whether a word is one of those that are known in both languages. */
export const isUsual = (word) => meaningsOf(word).length > 1;

/** Whether `word` from a question means `name`, also in the other language. A small word is no form of a name: "care" is not "car". */
export const means = (word, name) => word === name || ((!isQuestionWord(word) || isQuestionWord(name)) && meaningsOf(name).some((n) => sameWord(word, n)));

// "At school" and "for the team" are about all there is, and choose nothing among it.
const EVERYTHING = ('school university faculty department office college campus company firm job work scolar liceu colegiu serviciu munca lucru firma companie ' +
  'team colleague employee student pupil staff group people everyone everybody clasa grupa elev lume toata oameni event announcement news noutati everything thing stuff').split(' ');
// What stands where a name would, and is none: a time that is no day, a number, whose something is or how much of it.
const NAMELESS = (`${TIMES.en} ${TIMES.ro} ore anul amiaza inceput sfarsit final mijloc jumatate timp perioada moment ordine saptamanal weekly hour year noon midnight lunch dinner ` +
  'beginning middle rest half period dates spring summer autumn winter christmas easter unu trei patru cinci sase sapte opt zece unsprezece doisprezece ' +
  'one two three four five six seven eight nine ten eleven twelve meu mea mei mele tau ta tai tale nostru noastra nostri noastre vostru voastra vostri voastre ' +
  'ei ele lui ceva altceva ambele acelasi aceeasi fel complet intreg something else those all both same full whole least').split(' ');

/** Whether a word means all there is, as "events" does, or the place or the people of all of it. */
export const isEverything = (word) => EVERYTHING.some((name) => means(word, name));
/** Whether a word stands where a name would, and is none, as "week" and "whole". */
export const isNameless = (word) => /^\d/.test(word) || SMALL_TALK.has(word) || isSure(word) || NAMELESS.some((name) => means(word, name));

// How the words of one family end, in Romanian and in English: "lansează" and "lansare", "plătit" and "plată", "auditor" and "audit".
const FAMILY = [
  ' a am ati at ata ate au are area ari eaza ez ezi eze heaza hez hezi heze e em eti ere erea eri i im iti it ita ite ire irea iri esc esti este easca u ut uta uti ute and ind or oare ori ator atori itor itori',
  ' s es d ed ing ings er ers or ors e ion ions ation ations ment ments',
].map((endings) => new Set(endings.split(' ')));

/** Whether a word that is not a usual one is of the family of `name`: a verb for it, or who does it. */
function isRelated(word, name) {
  if (isUsual(word) || isQuestionWord(word) || SMALL_TALK.has(word)) return false;
  return meaningsOf(name).some((n) => {
    let at = 0;
    while (at < word.length && word[at] === n[at]) at++;
    for (; at >= 4; at--) if (FAMILY.some((ends) => ends.has(word.slice(at)) && ends.has(n.slice(at)))) return true;
    return false;
  });
}

/** The words of a text, with where they stand in it. `101/2` is one word, `atlas/meeting` two. */
const tokensOf = (text) => [...text.matchAll(/\d+\/\d+|[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));

/** A Romanian ending on a word of another language stands after a dash: "team-ul" is one word. */
const joined = (text) => text.replace(/(?<=\p{L}{2})-(?=(?:ul|ului|uri|urile|urilor)(?!\p{L}))/giu, '');

/**
 * Whether `typed` is `word` in a hurry: its letters in another order, one of them left out, or one typed twice. A short word
 * has at most two neighbours swapped, because "broad" is not "board". A wrong letter makes another word too often:
 * "contrast" and "contract", "lumea" (the people) and "lunea" (Monday).
 */
export function isSlip(typed, word) {
  if (typed[0] !== word[0] || typed === word || /\d/.test(word)) return false;
  let n = 0;
  while (n < word.length && typed[n] === word[n]) n++;
  if (typed.length === word.length && word.length > 5) return [...typed].sort().join('') === [...word].sort().join('');
  if (typed.length === word.length) return typed[n] === word[n + 1] && typed[n + 1] === word[n] && typed.slice(n + 2) === word.slice(n + 2);
  if (word.length < 5 || typed.length < 5) return false;
  if (typed.length < word.length) return n < typed.length && typed.slice(n) === word.slice(n + 1);
  return typed[n] === typed[n - 1] && typed.slice(n + 1) === word.slice(n);
}

const ORDINALS = new Map(['primul prima first', 'doilea doua second', 'treilea treia third', 'patrulea patra fourth'].flatMap((words, n) => words.split(' ').map((w) => [w, String(n + 1)])));
/** The words a question is read by, besides the names of things. */
const SOUGHT = [...new Set([...`${TIMES.en} ${TIMES.ro}`.split(' '), 'viitoare', ...ORDINALS.keys(), ...SMALL_WORDS])];

/**
 * A folded text with its typing mistakes corrected. Only a word that nobody knows is looked at, and only when it is
 * one slip away from only one of the `names`, or of the words a question is read by, which stand there without an
 * ending of their own: "supa" (the soup) is not "spui". `written`: the words that the entries say.
 */
function corrected(text, names, written) {
  const known = [...new Set([...names, 'deadline', 'termen', 'cost'].flatMap(meaningsOf))];
  return text.replace(/\p{L}{4,}/gu, (word) => {
    if (isQuestionWord(word) || written.has(word) || [known, ...SAME].some((same) => same.some((name) => sameWord(word, name)))) return word;
    const bare = [word, ...[...ENDINGS].filter((e) => word.endsWith(e)).map((e) => word.slice(0, -e.length))];
    const [meant, ...others] = [...known.filter((name) => bare.some((w) => isSlip(w, name) || isSlip(w, stem(name)))), ...SOUGHT.filter((w) => isSlip(word, w))];
    return meant && others.every((name) => means(name, meant)) ? meant : word; // "german" and "germana" are one word
  });
}

const names = (map) => [...map.keys()].sort((a, b) => b.length - a.length).join('|');
const MONTH = names(MONTHS);
const LONG_MONTH = [...MONTHS.keys()].filter((n) => n.length > 3).join('|');
const DAY = [...WEEKDAYS.keys()].filter((n) => n.length > 3 || n === 'joi').join('|');
const ARTICLED = { lunea: 1, martea: 2, miercurea: 3, joia: 4, vinerea: 5 };

/** Whether a thing is of a kind: "training" is also the kind of a safety-training. */
export const isNamed = (thing, kind) => thing === kind || thing.split('-').some((part) => part && means(part, kind));

/** The kinds of thing to look for in a question: the usual ones, and the others that entries are about. "Which events" is about all of them. */
function kindsOf(things) {
  const usual = KINDS.map(({ en }) => en[0]).filter((kind) => kind !== 'event' || things.some((t) => isNamed(t.name, kind)));
  return [...usual, ...new Set(things.map((t) => t.name).filter((name) => name && !usual.some((kind) => means(name, kind))))];
}

// What a question is about without its name.
const HINTS = [
  ['schedule', /\b(?:(?:opening|office|working|visiting) hours|ore(?:le)? de (?:program|lucru|vizita|functionare))\b/],
  ['meeting', /\b(?:ne (?:mai )?(?:vedem|intalnim|adunam|reunim|strangem)|we (?:\w+ )?(?:meet|gather))\b/],
  ['contact', /\b(?:(?:pe cine|cui|cu cine) (?:\w+ ){0,2}(?:sun|sunam|suna|scriu|scriem|scrie|anunt|anuntam|vorbesc|vorbim|vorbi|contactez|intreb|adresez|adresam|adresa|apelez)|who (?:\w+ ){1,2}(?:call|phone|write|mail|email|ask|contact|talk|speak|tell|reach|turn)|(?:call|reach|contact) (?:someone|somebody))\b/],
  ['leave', /\b(?:(?:cer|cerem|iau|luam|lua) (?:o zi |zile )?liber[ae]?|zi(?:le)? libere?a?|(?:days?|time) off)\b/],
];

const ASKING = 'c[aâ]nd|unde|ce|cine|cui|c[aâ]t[eiă]?|care|cum|when|where|what|who|how|which|is|are|do|does|can|will';
/** How a sentence begins that goes on asking. The question mark at the end of a message is often left out. */
const GOES_ON = new RegExp(`^(?:(?:[sșş]i|iar|dar|and|but|or|sau)\\s|(?:${ASKING})(?!\\p{L}))`, 'iu');
const NEXT = new RegExp(`\\s+(?:[sșş]i|iar|and)\\s+(?=(?:(?:de|din|la|[iî]n|p[aâ]n[aă]|pe|cu|at|by|until|from|in|on)\\s+){0,2}(?:${ASKING})(?!\\p{L}))`, 'iu');

/** What stands before the thing that a question is about: "la cantină", "about the canteen". */
const ABOUT = 'la|despre|pentru|pt|at|for|about|of';
const BEFORE_A_NAME = new RegExp(`\\b(?:${ABOUT}) (?:(?:the|an?) )?$`);
/** What is only told before a question, as in "sunt la doctor, ce avem mâine?", and not "la cantină, ce e mâine?". */
const TOLD_FIRST = new RegExp(`^(?!(?:${ASKING}|(?:de )?(?:${ABOUT}))\\b)(?:\\S+ ){2,}?\\S+[,;:] (?=(?:${ASKING})\\b)`);

/**
 * The questions in a message, apart. People ask two things at once ("unde e atelierul si cand e examenul?"), and
 * tell a story around what they ask, so a sentence that does not end in a question mark counts only when none does, or
 * when it goes on after one: "si parola la wifi", "grupa 302".
 *
 * @param {string} message
 * @returns {string[]}
 */
export function clausesOf(message) {
  const sentences = message.normalize('NFC').split(/(?<=[.?!])\s+|\n+/).map((s) => s.trim());
  const first = sentences.findIndex((s) => s.endsWith('?'));
  const asking = sentences.filter((s, n) => s.endsWith('?') || (n > first && (GOES_ON.test(s) || s.split(/\s+/).length <= 3)));
  return (first < 0 ? [message.normalize('NFC')] : asking).flatMap((s) => s.split(NEXT));
}

/** The first and last day of the month that `date` is in. */
function monthOf(date) {
  const from = `${date.slice(0, 7)}-01`;
  return { from, to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1) };
}

/**
 * The time a question names. Forms that say more come first. `week` is a numbered week, whose days only the
 * calendar knows.
 *
 * @param {(re: RegExp) => RegExpExecArray | null} take  Finds a form and uses up its words.
 * @param {string} today
 * @returns {{ from?: string, to?: string, week?: number, weekTo?: number, weekday?: number, later?: { from: string, to: string } } | undefined}  `weekday`: every week on it.
 *   `later`: the same day a month later, when only its number was given. `weekTo`: the last of several numbered weeks.
 */
function readTime(take, today) {
  const on = (date) => ({ from: date, to: date });
  const monday = addDays(today, 1 - weekdayOf(today));
  const month = (name) => MONTHS.get(name);
  const named = (name) => monthOf(nearDate('1', month(name), undefined, today));
  const weekday = () => take(new RegExp(`\\b(?:(?:${DAY})s?|${Object.keys(ARTICLED).join('|')})\\b`, 'g'));
  let m;

  take(/(?<!\b(?:la|ora) )\b(?:doua|trei|patru|cinci|sase|cateva|multe|(?:in|peste|de) \d{1,2}) luni\b/); // months, and not Monday
  // "The second week of January": a week belongs to the month that has most of its days, and with them its Thursday.
  const [nth, week, of] = [`${[...ORDINALS.keys()].join('|')}|ultima|last|\\d(?=(?:st|nd|rd|th|-?a)\\b)`, '(?:saptamana|sapt|week)', '(?:din|in|of|a lunii)'];
  if ((m = take(new RegExp(`\\b(?:(?:a )?(${nth})(?:st|nd|rd|th|-?a)? ${week}(?: ${of})?|${week} (?:a )?(\\d)(?:-a)? ${of}) (?:luna )?(${MONTH})\\b`)))) {
    const { from, to } = named(m[3]);
    const n = Number(ORDINALS.get(m[1]) ?? m[1] ?? m[2]);
    const thursday = n ? addDays(from, ((11 - weekdayOf(from)) % 7) + 7 * (n - 1)) : addDays(to, -((weekdayOf(to) + 3) % 7));
    return thursday > to || n === 0 ? { from, to } : { from: addDays(thursday, -3), to: addDays(thursday, 3) };
  }
  // "The week 11-17 January" is not week 11.
  if ((m = take(new RegExp(`\\b(?:saptamana|saptamanile|sapt|weeks?) (?:a )?(\\d{1,2})(?:-a)?(?:(?: ?- ?| (?:si|and|to|pana la) )(\\d{1,2}))?\\b(?!\\.\\d|(?: ?- ?\\d{1,2})? (?:${MONTH})\\b)`)))) return { week: Number(m[1]), ...(Number(m[2]) > Number(m[1]) && { weekTo: Number(m[2]) }) };

  // A date, with the weekday next to it if there is one. One that does not exist, such as 14.30, is no date.
  const dated = (re, read) => {
    const found = re.exec(take.text);
    const range = found && read(found);
    if (!range) return undefined;
    take(re);
    weekday();
    return range;
  };
  const day = (d, mo, y) => {
    const date = nearDate(d, mo, y, today);
    return date && isDate(date) ? on(date) : undefined;
  };
  const between = (from, to) => (from && to && from.from <= to.to ? { from: from.from, to: to.to } : undefined);
  const [to, nthOf] = ['(?: ?- ?| (?:si|and|to|pana (?:la|pe|in)|pe) )', '(?:st|nd|rd|th)?'];
  const date =
    dated(/\b(\d{4})-(\d{2})-(\d{2})\b/, ([, y, mo, d]) => day(d, mo, y)) ??
    dated(new RegExp(`\\b(\\d{1,2})${nthOf} (${MONTH})${to}(\\d{1,2})${nthOf} (${MONTH})\\b`), ([, a, first, z, last]) => between(day(a, month(first)), day(z, month(last)))) ??
    dated(new RegExp(`\\b(${MONTH}) (\\d{1,2})${nthOf}${to}(?:(${MONTH}) )?(\\d{1,2})${nthOf}\\b(?![:.]\\d)`), ([, first, a, last, z]) => between(day(a, month(first)), day(z, month(last ?? first)))) ??
    dated(new RegExp(`\\b(\\d{1,2})(?: ?- ?| (?:si|and|to|pana (?:la|pe|in)) )(\\d{1,2}) (${MONTH})\\b`), ([, a, z, mo]) => between(day(a, month(mo)), day(z, month(mo)))) ??
    dated(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})\\b(?: (\\d{4})\\b)?`), ([, d, mo, y]) => day(d, month(mo), y)) ??
    dated(new RegExp(`\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)`), ([, mo, d]) => day(d, month(mo))) ??
    dated(/(?<!\b(?:la|ora|at|sala|salii|camera|camerei|aula|aulei|room|cabinet\w*|etaj\w*|floor|nr|numarul|number) |[\d.:])\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?\b(?![.:]\d)/, ([, d, mo, y]) => day(d, mo, y));
  // "The week of 11 January" has seven days, whichever of them is named.
  if (date && date.from === date.to && take(/\b(?:week (?:of|from|starting|beginning)|(?:saptamana|sapt)(?: (?:din|de pe|de la|cu|care incepe (?:pe|la|cu)))?) (?:the )?(?=\|)/)) {
    const first = addDays(date.from, 1 - weekdayOf(date.from));
    return { from: first, to: addDays(first, 6) };
  }
  if (date) return date;

  // The day alone, as in "pe 13" or "the 13th", is the next one that comes. Before the name of a thing it is a number.
  const alone = dated(/\b(?:(?:pe|din|on) (\d{1,2})|(?:(?:the|on) |(?<=\b(?:by|until) ))(\d{1,2})(?:st|nd|rd|th))\b(?![:./-]?\d| ?%)/, ({ 0: found, 1: d = '', 2: nth = '', index }) => {
    const rest = take.text.slice(index + found.length);
    const next = /^ ([\p{L}\p{N}]+)/u.exec(rest)?.[1];
    if (next === 'de' || (next && !isQuestionWord(next)) || /^ (?:si|and|to|sau|or|pana (?:la|pe|in)) \d/.test(rest)) return undefined;
    const days = Array.from({ length: 62 }, (_, n) => addDays(today, n)).filter((date) => Number(date.slice(8)) === Number(d || nth));
    return days.length ? { ...on(days[0]), ...(days[1] && { later: on(days[1]) }) } : undefined;
  });
  if (alone) return alone;

  if ((m = take(/\b(?:in|peste) (\d{1,2}) (?:de )?(?:zile|days)\b/))) return on(addDays(today, Number(m[1])));
  if (take(/\b(?:(?:saptamana|sapt) (?:viitoare|urmatoare|care vine)|next week)\b/)) return { from: addDays(monday, 7), to: addDays(monday, 13) };
  if (take(/\b(?:(?:saptamana|sapt) (?:asta|aceasta|curenta)|this week|(?:restul|sfarsitul) saptamanii|(?:rest|end) of the week)\b/)) return { from: today, to: addDays(monday, 6) };
  // "Last week" has passed, and "the last week of January" can be still to come.
  const last = (what, ro) => take(new RegExp(`\\b(?:(?<!the )last (${what})(?! of)|${ro})\\b`));
  if (last('week', '(?:saptamana|sapt) trecuta')) return { from: addDays(monday, -7), to: addDays(monday, -1) };
  if (last('month', 'luna trecuta')) return monthOf(addDays(monthOf(today).from, -1));
  if ((m = last(DAY, `(${DAY}|${Object.keys(ARTICLED).join('|')}) trecuta?`))) {
    const day = ARTICLED[m[2]] ?? WEEKDAYS.get(m[1] ?? m[2]);
    return on(addDays(today, -((weekdayOf(today) - day + 6) % 7) - 1));
  }
  if (take(/\b(?:luna (?:viitoare|urmatoare)|next month)\b/)) return monthOf(addDays(monthOf(today).to, 1));
  if (take(/\b(?:luna (?:asta|aceasta|curenta)|this month)\b/)) return { from: today, to: monthOf(today).to };
  if ((m = take(new RegExp(`\\b(?:in|din|pe|luna|during) (?:luna )?(?!noi\\b)(${MONTH})\\b`)))) return named(m[1]); // "in noi" is "in us"
  if (take(/\bweekend(?:ul)?\b/)) {
    const saturday = addDays(monday, 5);
    return { from: [today, saturday].sort()[1], to: addDays(monday, 6) };
  }
  if (take(/\b(?:poimaine|day after tomorrow)\b/)) return on(addDays(today, 2));
  if (take(/\b(?:maine|tom+or+ow|tmrw?)\b/)) return on(addDays(today, 1));
  if (take(/\b(?:azi|astazi|today|diseara|tonight)\b/)) return on(today);
  if (take(/\b(?:ieri|yesterday)\b/)) return on(addDays(today, -1));
  // "Next Tuesday" is not today.
  if ((m = take(new RegExp(`\\b(?:next (${DAY})|(${DAY}|${Object.keys(ARTICLED).join('|')}) (?:viito(?:r|are)|urmato(?:r|are)|care vine))\\b`)))) return on(addDays(today, ((ARTICLED[m[2]] ?? WEEKDAYS.get(m[1] ?? m[2])) - weekdayOf(today) + 6) % 7 + 1));
  if ((m = weekday())) {
    const isEvery = /\b(?:every|each|fiecare) $/.test(take.text.slice(0, m.index));
    const day = WEEKDAYS.get(m[0]) ?? WEEKDAYS.get(m[0].replace(/s$/, '')); // "tues" is a name of its own, and "every fridays" a slip
    const every = ARTICLED[m[0]] ?? (isEvery || m[0].endsWith('days') ? day : undefined);
    return { ...on(addDays(today, ((every ?? day) - weekdayOf(today) + 7) % 7)), ...(every && { weekday: every }) };
  }
  // "mai" is also "more" and "may" a verb, so only the other months can stand on their own.
  return (m = take(new RegExp(`\\b(${LONG_MONTH})\\b`))) ? named(m[1]) : undefined;
}

/**
 * The saved name in "what do you know about Atlas?", the question that the introduction gives for each of them. There it is
 * the name, whatever else the word could be: "Mai", "Today", "News".
 *
 * @param {string} question
 * @param {{ form: string, key: string, exact: boolean }[]} names
 */
export function nameAsked(question, names) {
  if (question.length > 200) return undefined; // no name is that long, and the pattern is slow on a very long message
  const said = /^\s*(?:what do you know about|ce [sșş]tii despre) (.+?)[^\p{L}\p{N}]*$/iu.exec(question)?.[1];
  return said && names.find((n) => n.form === fold(said) && !(n.exact && said === fold(said)));
}

/**
 * @param {string} question
 * @param {{ today: string, names: { form: string, key: string, exact: boolean }[], isThing?: (name: { form: string, key: string }) => boolean, things: { name: string, number?: string }[], groups: Set<string>, places?: string[], written?: Set<string> }} known
 *   `names`: what subjects are called; an `exact` one counts only in capitals. `isThing`: whether one of them is only the
 *   name of a kind of thing. `things`: what entries are about, such as the report number 2. `groups`: the group numbers
 *   in use. `places`: where they are, folded. `written`: the words of their texts, which are no typing mistakes.
 * @returns {{
 *   time?: { from?: string, to?: string, week?: number, weekTo?: number, weekday?: number, later?: { from: string, to: string }, upTo?: boolean, after?: string },
 *   text: string,
 *   deadlines: boolean,
 *   hint?: string,
 *   place?: string,
 *   groups: string[],
 *   about: string[],
 *   kinds: { name: string, typed: string, named: boolean, number?: string, byVerb?: boolean }[],
 *   others: { word: string, typed: string, named: boolean, isUnknown: boolean }[],
 * }} `others`: the words that mean something and are none of the rest. `named`: a word stands where the name of a
 *   subject would, as "chemistry" in "the chemistry exam". In Romanian the name comes after, "examenul chimie", and what
 *   comes before is mostly a verb: "când scriem raportul". `byVerb`: only a verb says it, as in "when do we launch".
 *   `isUnknown`: a word names something by itself, as "canteen", or because it stands after "at" or "about".
 *   `text`: the question, folded and without typing mistakes. `place`: one of the known places, written in full.
 *   `upTo`: the days before that time are meant too, as in "by Friday". `after`: only the days that follow this one are.
 *   `hint`: the kind it is about without naming it, as in "when do we meet".
 */
export function readQuestion(question, { today, names: subjects, isThing = () => false, things, groups: inUse, places = [], written: said = new Set() }) {
  const written = joined(question.normalize('NFC'));
  const name = nameAsked(written, subjects);
  if (name && !isThing(name)) return { text: fold(written), deadlines: false, groups: [], about: [name.key], kinds: [], others: [] };

  const partsOf = (form) => fold(form).split(/[\s-]+/);
  const text = corrected(fold(written), [...subjects.filter((s) => !s.exact).flatMap((s) => partsOf(s.form)), ...things.flatMap((t) => t.name.split('-'))], said)
    .replace(/(?<=\b(?:pot|poti|poate|putem|puteti|voi|vei|va|vom|veti|vor) )prezenta\b/, 'prezentare'); // the verb, and not who was present
  const tokens = tokensOf(text);
  const typed = tokensOf(written).map((t) => t.word);
  if (typed.length !== tokens.length) typed.splice(0, typed.length, ...tokens.map((t) => t.word));
  const used = new Set();
  const free = (at, size = 1) => {
    for (let n = at; n < at + size; n++) if (n >= tokens.length || used.has(n)) return false;
    return true;
  };
  const use = (at, size = 1) => {
    for (let n = at; n < at + size; n++) used.add(n);
  };

  const take = (re) => {
    const once = re.flags.includes('g') ? [...take.text.matchAll(re)] : [re.exec(take.text)].filter(Boolean);
    for (const m of once) for (const [n, t] of tokens.entries()) if (t.start < m.index + m[0].length && t.end > m.index) used.add(n);
    for (const m of once) take.text = take.text.slice(0, m.index) + '|'.repeat(m[0].length) + take.text.slice(m.index + m[0].length);
    return once[0] ?? null;
  };
  // "Lab 4.10" is a room when a place is called so, and otherwise the lab on 4 October.
  take.text = text.replace(/\p{L}+ \d{1,2}\.\d{1,2}\b/gu, (found) => (places.some((p) => new RegExp(`${found.replace('.', '\\.')}(?!\\d)`).test(p)) ? found.replace('.', '_') : found));
  // The day in a name that is saved is no time: "monday meeting", "8 martie".
  for (const name of new Set([...subjects.filter((s) => !s.exact).map((s) => fold(s.form)), ...things.map((t) => t.name.replaceAll('-', ' '))])) {
    if (!name.includes(' ') || !text.includes(name)) continue;
    take.text = take.text.split(name).map((part, n, parts) => (n && /(?<![\p{L}\p{N}])$/u.test(parts[n - 1]) && /^(?![\p{L}\p{N}])/u.test(part) ? `${'_'.repeat(name.length)}${part}` : n ? `${name}${part}` : part)).join('');
  }
  let time = readTime(take, today);
  if (time && take(/(?<=^[^|]*)\b(?:pana(?: la(?: data de)?| pe| in)?|inainte de|until|till|by|before)(?: (?:the|this|next))? (?=\|)/)) time.upTo = true;
  else if (time?.to && take(/\b(?:after|dupa)(?: (?:the|data de))? (?=\|)/)) time = { from: addDays(time.to, 1), to: addDays(time.to, 366), after: time.to };
  take(/\bin order to\b/); // and nothing that somebody orders
  // "The lab session" is the lab, and "the exam session" the weeks of the exams.
  const isSaid = (re) => subjects.some((s) => re.test(s.form)) || things.some((t) => re.test(t.name));
  if (!isSaid(/\bsession/)) take(/(?<=\b(?:training|lab|laboratory|practice|study) )sessions?\b/);
  if (isSaid(/^(?!.*\bexam).*\bses(?:sion|iun)/)) take(/\bexam(?:ination)?s?(?= session)|(?<=\bsesiun\w* (?:de )?)examen\w*/);
  const deadlines = !!take(/\b(?:deadline\w*|due|termen\w*(?: limita)?|data limita|pana cand|(?:de|sa|se) preda\w*|preda[mu]|predat[ae]?|(?:hand|handed|turn|turned) in|submi(?:t|ssion)\w*)\b/);
  const hint = HINTS.find(([, re]) => take(re))?.[0];

  /** Whether a number goes on from the one before it, as the 10 of "room 2.10". */
  const goesOn = (n) => /^\d/.test(tokens[n]?.word ?? '') && text[tokens[n].start - 1] === '.';
  const isPlace = (n) => /^(?:sala|salii|camera|camerei|aula|aulei|room|lab\w*|cabinet\w*|etaj\w*|floor|nr|numarul|number)$/.test(tokens[n - 1]?.word ?? '') || (goesOn(n) && isPlace(n - 1));

  // A number is a group when the question says so, or when an entry uses it and no word makes it something else.
  const groups = [];
  for (const [n, { word }] of tokens.entries()) {
    if (used.has(n) || !/^\d+(?:\/\d+)?$/.test(word)) continue;
    const before = tokens[n - 1]?.word ?? '';
    const isNext = /^(?:grup\w*|gr|groups?)$/.test(before);
    const said = isNext || (groups.length > 0 && /^(?:si|and|sau|or)$/.test(before));
    const isUsed = [...inUse].some((g) => g === word || g.startsWith(`${word}/`) || word.startsWith(`${g}/`));
    if (said || (word.length > 2 && isUsed && !isPlace(n))) {
      groups.push(word);
      use(isNext ? n - 1 : n, isNext ? 2 : 1);
    }
  }

  // The words of a name stand in another order in the other language: "sala mare", "the large room".
  const isCalled = (n, parts) => free(n, parts.length) && parts.every((p) => tokens.slice(n, n + parts.length).some(({ word }) => means(word, p) || (!isQuestionWord(word) && sameWord(p, word))));

  /** The longest name wins over a part of it, and names beside it still count. */
  const longest = (hits) => hits.filter((hit) => !hits.some((h) => h.size > hit.size && h.at <= hit.at && hit.at + hit.size <= h.at + h.size));

  const called = subjects
    .flatMap((name) => {
      const { form, key, exact } = name;
      const parts = exact ? [form] : partsOf(form);
      const at = tokens.findIndex((_, n) => (exact ? free(n) && typed[n] === form.toUpperCase() : isCalled(n, parts)));
      return at < 0 ? [] : [{ key, at, size: parts.length, isThing: isThing(name) }];
    });
  const hits = longest(called).filter((hit) => !hit.isThing);
  const about = new Set(hits.map((hit) => hit.key));
  for (const { at, size } of hits) use(at, size);

  // "Meeting room B" is a place and no meeting.
  const place = places.find((name) => {
    const parts = tokensOf(name);
    const at = parts.length > 1 ? tokens.findIndex((_, n) => free(n, parts.length) && !goesOn(n + parts.length) && parts.every(({ word }, k) => tokens[n + k].word === word)) : -1;
    if (at >= 0) use(at, parts.length);
    return at >= 0;
  });

  // "the second report" is the report number 2, when there is one with that number. The subject can stand between.
  const past = (n, step) => (hits.some((h) => h.at <= n && n < h.at + h.size) ? past(n + step, step) : n);
  const nth = (at, size, name) => {
    const word = (n) => tokens[n]?.word;
    const [before, after] = [past(at - 1, -1), past(at + size, 1)];
    const said = /^al?$/.test(word(after)) ? word(after + 1) : /^(?:doua|treia|patra)$/.test(word(before)) && word(before - 1) !== 'a' ? undefined : word(before);
    return things.find((t) => t.number && t.number === ORDINALS.get(said) && isNamed(t.name, name))?.number;
  };
  // "when can we visit the archive", "how to request a card": what is done to the thing, and not the thing. But a whole name
  // counts, as in "when do we launch".
  const isVerb = (n) => /^(?:i|we|you|they)$/.test(tokens[n - 1]?.word ?? '') || (tokens[n - 1]?.word === 'to' && /^(?:how|where|when|want|have|need|like|able)$/.test(tokens[n - 2]?.word ?? ''));
  for (const n of tokens.keys()) if (free(n) && isVerb(n) && KINDS.some(({ en }) => en.includes(tokens[n].word)) && !called.some((hit) => hit.at === n)) use(n, 1);

  const asked = [];
  for (const name of kindsOf(things)) {
    const parts = name.split('-');
    const size = parts.length;
    const isOnlyInCapitals = size === 1 && isEverydayWord(name); // as a name that is saved: "where is it" is not about IT
    const all = [...tokens.keys()].filter((n) => isCalled(n, parts) && (!isOnlyInCapitals || typed[n] === name.toUpperCase())).map((at) => {
      const next = free(at + size) && /^\d{1,2}$/.test(tokens[at + size].word) ? tokens[at + size].word : undefined;
      return { name, at, size: size + (next ? 1 : 0), typed: typed.slice(at, at + size).join(' '), number: next ?? nth(at, size, name) };
    });
    const numbered = all.filter((k) => k.number);
    asked.push(...(numbered.length ? numbered : all.slice(0, 1)));
  }
  for (const { at, size } of asked) use(at, size);

  const nouns = new Set(asked.map((k) => k.at));
  // Nothing is named, so a verb may say it: "când se lansează", "is the auditor coming".
  const related = (parts) => tokens.findIndex(({ word }, n) => free(n) && parts.some((p) => isRelated(word, p)));
  if (!about.size && !asked.length) for (const name of subjects) if (!name.exact && related(partsOf(name.form)) >= 0 && !isThing(name)) about.add(name.key);
  if (!asked.length) {
    for (const name of new Set(things.map((t) => t.name))) {
      const at = related(name.split('-'));
      if (at >= 0) asked.push({ name, at, size: 1, typed: typed[at], byVerb: true });
    }
    for (const { at } of asked) use(at);
  }

  const isKind = (n) => nouns.has(n);
  const nameIsAfter = languageOf(question) === 'ro';
  const isAfterOf = (n) => {
    const at = /^(?:the|an?)$/.test(tokens[n - 1]?.word ?? '') ? n - 2 : n - 1; // "of the canteen"
    return /^(?:la|de|din|pentru|despre|for|of|about)$/.test(tokens[at]?.word ?? '');
  };
  const told = TOLD_FIRST.exec(text)?.[0].length ?? 0;
  const others = [...tokens.entries()]
    .filter(([n, { word }]) => !used.has(n) && !isQuestionWord(word) && !isEverydayWord(word) && !ORDINALS.has(word) && (/^\d+$/.test(word) ? isPlace(n) : word.length > 1))
    .map(([n, { word, start }]) => {
      const isRoom = isPlace(n + 1);
      const before = text.slice(0, start);
      return {
        word,
        typed: isRoom && /^\d{1,3}$/.test(tokens[n + 1]?.word) && !goesOn(n + 2) ? `${typed[n]} ${typed[n + 1]}` : typed[n],
        named: !isNameless(word) && (isAfterOf(n) || (nameIsAfter ? isKind(n - 1) || (isKind(n + 1) && isUsual(word)) : isKind(n + 1) && !isVerb(n))),
        isUnknown: start >= told && !isNameless(word) && !isEverything(word) && (isUsual(word) || BEFORE_A_NAME.test(before)) && !((isRoom || means(word, 'room')) && /\b(?:ce|care|what|which)\s+$/.test(before)),
      };
    });
  return { text, time, deadlines, hint, place, groups, about: [...about], kinds: longest(asked).map(({ name, at, typed: t, number, byVerb }) => ({ name, typed: t, number, byVerb, named: isAfterOf(at) || isKind(at + (nameIsAfter ? -1 : 1)) })), others };
}
