/**
 * Properties of the knowledge base readers, checked on generated input. The generators follow the
 * grammar in syntax.js and when.js, so most inputs are valid or one slip away from valid.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { addDays, buildWeeks, isDate, weekDates, weekOf, weekdayOf } from '../src/kb/calendar.js';
import { fold, toKey } from '../src/kb/fold.js';
import { problemsText } from '../src/kb/problems.js';
import { formatOp, parseStatements } from '../src/kb/syntax.js';
import { formatSlot, parseSlot } from '../src/kb/when.js';

/** Check a predicate on generated values. A failure prints the seed and the smallest failing value. */
const holds = (numRuns, ...args) => fc.assert(fc.property(...args), { numRuns });

const days = (min, max) =>
  fc
    .date({ min: new Date(`${min}T00:00:00Z`), max: new Date(`${max}T00:00:00Z`), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10));
const anyDay = days('0001-01-01', '9998-12-31');
const today = days('2020-01-01', '2040-12-31');

/** Text with what people and phones really type in it: diacritics, emoji, dashes, odd spaces. */
const PIECES = ['a', 'meeting', 'Ședință', 'ȘTIINȚĂ', 'ţ', '7', '12', ' ', '  ', '\u00a0', '\t', '-', '\u2013', '.', ',', ':', '/', '#', '*', '_', '(', ')', '=', '\u{1f600}', '\u0306', 'İ', 'ß', '\u200b'];
const words = fc.string({ unit: fc.constantFrom(...PIECES), maxLength: 8 });

/** The text, or the text with one slip: a character left out, added or replaced. */
const maybeSlipped = (texts) =>
  fc.oneof(
    { weight: 4, arbitrary: texts },
    {
      weight: 1,
      arbitrary: fc
        .tuple(texts, fc.nat(), fc.constantFrom(0, 1), fc.constantFrom('', '\n', ...PIECES))
        .map(([text, at, removed, added]) => {
          const i = at % (text.length + 1);
          return text.slice(0, i) + added + text.slice(i + removed);
        }),
    },
  );

// --- times ---

const clock = fc
  .tuple(fc.nat(23), fc.oneof(fc.constant(0), fc.nat(59)))
  .map((parts) => parts.map((n) => String(n).padStart(2, '0')).join(':'));
const hours = fc.oneof(
  fc.constant({}),
  clock.map((start) => ({ start })),
  fc
    .tuple(clock, clock)
    .filter(([a, b]) => a !== b)
    .map((both) => both.sort())
    .map(([start, end]) => ({ start, end })),
);
const group = fc.tuple(fc.nat(999), fc.option(fc.nat(9))).map(([n, half]) => (half === null ? `${n}` : `${n}/${half}`));
const groups = fc.array(group, { minLength: 1, maxLength: 3 });
/** One of the ways in which people write a list of groups. */
const typedGroups = (list) =>
  fc
    .tuple(fc.constantFrom('', 'grupele ', 'groups ', 'Grupa '), fc.constantFrom(', ', ','), fc.constantFrom(', ', ' and ', ' și ', ', and '))
    .map(([name, between, last]) => `${name}${[list.slice(0, -1).join(between), list.at(-1)].filter(Boolean).join(last)}`);
const audience = fc.oneof(
  fc.constant({}),
  groups.map((list) => ({ groups: list })),
);

const slotOf = (dates) =>
  fc
    .tuple(
      fc.oneof(
        fc.tuple(dates, fc.option(fc.integer({ min: 1, max: 40 })), hours).map(([date, more, time]) => ({ type: 'at', date, ...(more && { dateTo: addDays(date, more) }), ...time })),
        fc.tuple(fc.integer({ min: 1, max: 7 }), hours).map(([weekday, time]) => ({ type: 'weekly', weekday, ...time })),
        fc
          .tuple(fc.integer({ min: 1, max: 99 }), fc.nat(20))
          .map(([weekFrom, more]) => ({ type: 'week', weekFrom, weekTo: Math.min(99, weekFrom + more) })),
        fc.constant({ type: 'tbd' }),
      ),
      audience,
    )
    .map(([time, who]) => ({ ...time, ...who }));

const WEEKDAYS = [
  ['luni', 'Lun', 'monday', 'Mon.'],
  ['marți', 'marţi', 'mar', 'Tuesday', 'tues'],
  ['miercuri', 'mie', 'WED', 'wednesday'],
  ['joi', 'thu', 'Thurs', 'thursday'],
  ['Vineri', 'vin', 'fri', 'friday'],
  ['sâmbătă', 'sambata', 'sam', 'sat.', 'Saturday'],
  ['duminică', 'dum', 'sun', 'sunday'],
];
const MONTHS = ['ianuarie', 'Feb', 'martie', 'apr.', 'mai', 'June', 'iul', 'august', 'sept', 'oct', 'NOIEMBRIE', 'december'];

/** One of the ways in which people write a slot. A day has its year, so that it means one thing. */
const typedSlot = (slot) => {
  const either = (...texts) => fc.constantFrom(...texts);
  const short = (time) => time.replace(/^0/, '');
  const typedHours = ({ start, end }) => {
    if (!start) return fc.constant('');
    const one = (time) => either(time, short(time), time.replace(':', '.'));
    const bare = (time) => (time.endsWith(':00') ? fc.oneof(one(time), fc.constant(short(time.slice(0, 2)))) : one(time));
    const said = (...parts) => fc.tuple(...parts).map((texts) => texts.join(' '));
    if (!end) return fc.oneof(one(start), said(either('ora', 'la', 'at', 'from', 'de la', 'la ora'), bare(start)));
    return fc.oneof(
      fc.tuple(bare(start), either('-', ' - ', '\u2013'), bare(end)).map((parts) => parts.join('')),
      said(either('de la', 'De la ora'), bare(start), either('la', 'până la'), bare(end)),
      said(either('from'), bare(start), either('to'), bare(end)),
      said(one(start), either('to', 'la'), bare(end)),
    );
  };
  const typedDay = (date) => {
    const [year, month, day] = date.split('-');
    const [m, d] = [Number(month), Number(day)];
    return fc
      .tuple(
        either('', ...WEEKDAYS[weekdayOf(date) - 1].flatMap((name) => [`${name} `, `${name}, `])),
        either(date, `${day}.${month}.${year}`, `${d}.${m}.${year}`, `${d} ${MONTHS[m - 1]} ${year}`),
      )
      .map((parts) => parts.join(''));
  };
  const { weekFrom, weekTo } = slot;
  const day = {
    at: () => (slot.dateTo ? fc.tuple(typedDay(slot.date), either('-', ' - ', ' \u2013 '), typedDay(slot.dateTo)).map((parts) => parts.join('')) : typedDay(slot.date)),
    weekly: () =>
      fc.tuple(either('every', 'în fiecare', 'In fiecare'), either(...WEEKDAYS[slot.weekday - 1])).map((parts) => parts.join(' ')),
    week: () =>
      fc
        .tuple(
          either('week', 'Săptămâna', 'sapt.', 'sapt'),
          weekTo > weekFrom ? either(`${weekFrom}-${weekTo}`, `${weekFrom} \u2013 ${weekTo}`) : either(`${weekFrom}`),
        )
        .map((parts) => parts.join(' ')),
    tbd: () => either('tbd', 'TBD'),
  }[slot.type]();
  const who = slot.groups ? fc.tuple(typedGroups(slot.groups), either('', ' ')).map(([list, space]) => `(${space}${list}${space})`) : fc.constant('');
  return fc
    .tuple(day, typedHours(slot), who, either(' ', '  ', '\u00a0'))
    .map(([a, b, c, space]) => [a, b, c].filter(Boolean).join(space));
};
const typed = slotOf(days('1990-01-01', '2060-12-31')).chain((slot) => typedSlot(slot).map((text) => ({ slot, text })));

const WHEN_CODES = ['bad-when', 'bad-date', 'weekday-mismatch', 'bad-time', 'reversed-range', 'bad-week', 'bad-group'];

test('parseSlot: the canonical text of a slot reads back to the slot, whatever the day', () =>
  holds(500, slotOf(anyDay), today, (slot, today) => {
    assert.deepEqual(parseSlot(formatSlot(slot), { today }), { ok: true, slot });
  }));

test('parseSlot: every way of writing a time reads to the same slot', () =>
  holds(1000, typed, today, ({ slot, text }, today) => {
    assert.deepEqual(parseSlot(text, { today }), { ok: true, slot });
  }));

test('parseSlot: a slip gives a slot that can be written back, or a documented error', () =>
  holds(1000, maybeSlipped(typed.map((t) => t.text)), today, (text, today) => {
    const read = parseSlot(text, { today });
    if (!read.ok) return assert.ok(WHEN_CODES.includes(read.code), read.code);
    assert.deepEqual(parseSlot(formatSlot(read.slot), { today }), read);
  }));

test('parseSlot: a range has to go forward', () =>
  holds(500, clock, clock, today, (start, end, today) => {
    const read = parseSlot(`every fri ${start}-${end}`, { today });
    if (start < end) assert.deepEqual(read.slot, { type: 'weekly', weekday: 5, start, end });
    else assert.deepEqual(read, { ok: false, code: 'reversed-range' });
  }));

test('parseSlot: a day without a year lands between 90 days back and 275 ahead', () =>
  holds(500, today, fc.integer({ min: -90, max: 275 }), (today, n) => {
    const [, month, day] = addDays(today, n).split('-');
    const { slot } = parseSlot(`${day}.${month}`, { today });
    assert.equal(slot.date.slice(5), `${month}-${day}`);
    assert.ok(addDays(today, -90) <= slot.date && slot.date <= addDays(today, 275), slot.date);
  }));

// --- statements ---

const key = fc
  .array(fc.constantFrom('atlas', 'orion', 'Report 2', 'Review', 'room', 'B25', '101', 'Ședință'), { minLength: 1, maxLength: 3 })
  .map((parts) => parts.join('/'));
const asShown = (name) => name.replaceAll('/', ': ');
const address = fc.constantFrom(
  'https://example.org',
  'http://example.org/a_b?x=1',
  'HTTPS://example.org/?next=https://example.com',
  'https://example.org/#a=b',
);
const block = fc.array(fc.oneof(words, fc.constantFrom('when: 20.11', 'cancel #3', 'text: x', '*note:* y')), { minLength: 1, maxLength: 3 });
const anySlot = typed.map((t) => t.text);

const VALUES = {
  kind: fc.constantFrom('event', 'Deadline', 'rule', 'link', 'info'),
  when: anySlot,
  where: fc.oneof(fc.constantFrom('Room 2', 'online'), words),
  for: groups.chain(typedGroups),
  certainty: fc.constantFrom('confirmed', 'tentative'),
  until: fc.constantFrom('30.11', 'luni 30.11.2026', '2027-01-15'),
  points: fc.constantFrom('0', '25', '2,5', '0.50', '9999.99'),
  text: block.map((lines) => lines.join('\n  ')),
  note: block.map((lines) => lines.join('\n')),
  url: fc.oneof(address, fc.tuple(words, address).map(([label, url]) => `${label} = ${url}`)),
  to: fc.array(fc.oneof(key, words), { minLength: 1, maxLength: 3 }).map((items) => items.join(', ')),
  was: fc.oneof(anySlot, fc.constantFrom('Room 2', '29.02', 'joi 20.11'), words),
};
const ENTRY = ['kind', 'when', 'when', 'where', 'for', 'certainty', 'until', 'points', 'text', 'note', 'url', 'url'];
const TAKES = {
  add: ENTRY,
  update: [...ENTRY, 'was'],
  move: ['when', 'when', 'where', 'was'],
  fix: [...ENTRY, 'was'],
  cancel: ['note', 'was'],
  retire: [],
  link: ['to'],
  alias: ['to'],
};
const BY_NUMBER = ['update', 'move', 'fix', 'cancel', 'retire'];

const statement = fc.constantFrom(...Object.keys(TAKES)).chain((verb) => {
  const number = fc.integer({ min: 1, max: 999_999_999 }).map((n) => `#${n}`);
  const fields = fc.shuffledSubarray(TAKES[verb]).chain((names) =>
    fc.tuple(
      ...names.map((name) =>
        fc
          .tuple(fc.constantFrom(`${name}: `, `${name}:`, `${name.toUpperCase()} : `, `*${name}:* `, `*${name}*: `), maybeSlipped(VALUES[name]))
          .map((parts) => parts.join('')),
      ),
    ),
  );
  return fc
    .tuple(fc.oneof(key, key.map(asShown), ...(BY_NUMBER.includes(verb) ? [number] : [])), fields)
    .map(([target, lines]) => [`${verb} ${target}`, ...lines].join('\n'));
});
const message = fc.tuple(fc.array(maybeSlipped(statement), { minLength: 1, maxLength: 3 }), fc.constantFrom('\n', '\n\n', '\r\n')).map(
  ([statements, between]) => statements.join(between),
);

test('parseStatements: takes any text, and every op reads back from its canonical text', () =>
  holds(1500, fc.oneof({ weight: 9, arbitrary: message }, { weight: 1, arbitrary: fc.string({ unit: 'binary' }) }), today, (text, today) => {
    const { ops, errors } = parseStatements(text, { today });
    const lines = text.split(/\r\n?|[\n\u2028\u2029]/).length;
    for (const { line, code } of errors) assert.ok(code && line >= 1 && line <= lines, `${code} on line ${line}`);
    for (const op of ops) {
      const written = formatOp(op);
      assert.deepEqual(parseStatements(written, { today }), { ops: [{ ...op, line: 1 }], errors: [] }, written);
    }
  }));

test('parseStatements: a name reads to the same key with a slash and the way it is shown', () =>
  holds(300, key, today, (name, today) => {
    const [written, shown] = [name, asShown(name)].map((text) => parseStatements(`add ${text}\nwhen: tbd`, { today }));
    assert.deepEqual(shown, written);
  }));

test('problemsText: every problem of any text is told in both languages, with the text and without it', () =>
  holds(1000, fc.oneof({ weight: 9, arbitrary: message }, { weight: 1, arbitrary: fc.string({ unit: 'binary' }) }), today, (text, today) => {
    const { errors } = parseStatements(text, { today });
    if (!errors.length) return;
    for (const lang of ['en', 'ro']) {
      for (const source of [text, undefined]) {
        const told = problemsText(errors, { weeks: [], today, lang }, source);
        assert.ok(told.split('\n').length > 1, told);
        assert.doesNotMatch(told, /undefined|NaN|\[object/);
      }
    }
  }));

// In a change a dash takes the field away, which an op says with null.
const isText = (text) => text && text !== '-';
const line = words.map((text) => text.replace(/\s+/g, ' ').trim()).filter(isText);
const textBlock = block.map((lines) => lines.map((text) => text.trim()).filter(Boolean).join('\n')).filter(isText);
const orGone = (value) => fc.oneof({ weight: 4, arbitrary: value }, { weight: 1, arbitrary: fc.constant(null) });
const folded = key.map(toKey);
const label = fc.oneof(fc.constant(''), line, fc.tuple(line, line).map((parts) => parts.join(' = ')));
const entryFields = fc.record(
  {
    kind: fc.constantFrom('event', 'deadline'),
    when: fc.array(slotOf(anyDay), { minLength: 1, maxLength: 2 }),
    where: orGone(line),
    groups: orGone(groups),
    certainty: fc.constantFrom('confirmed', 'tentative'),
    until: orGone(anyDay),
    points: orGone(fc.nat(999_999).map((n) => n / 100)),
    text: orGone(textBlock),
    note: orGone(textBlock),
    urls: fc.array(fc.record({ label, url: address }, { noNullPrototype: true }), { minLength: 1, maxLength: 2 }),
  },
  { requiredKeys: ['when'], noNullPrototype: true },
);
const was = fc.oneof(
  slotOf(anyDay).map((slot) => ({ when: [slot] })),
  fc.constantFrom('Room 2', 'la meeting').map((where) => ({ where })),
);
const target = fc.oneof(folded.map((key) => ({ key })), fc.integer({ min: 1, max: 999_999_999 }).map((lineage) => ({ lineage })));
const change = fc
  .tuple(fc.constantFrom('update', 'fix'), target, entryFields, fc.option(was))
  .map(([verb, target, fields, was]) => ({ verb, target, fields, ...(was && { was }) }));
const naming = fc.oneof(
  fc.tuple(fc.constant('link'), fc.array(folded, { minLength: 1, maxLength: 3 })),
  fc.tuple(fc.constant('alias'), fc.array(line.filter((text) => !text.includes(',')), { minLength: 1, maxLength: 3 })),
);
const named = fc.tuple(naming, folded).map(([[verb, to], key]) => ({ verb, target: { key }, fields: {}, to }));

test('formatOp: the text of any op reads back to the op', () =>
  holds(500, fc.oneof({ weight: 3, arbitrary: change }, { weight: 1, arbitrary: named }), today, (op, today) => {
    const written = formatOp(op);
    assert.deepEqual(parseStatements(written, { today }), { ops: [{ ...op, line: 1 }], errors: [] }, written);
  }));

// --- calendar ---

test('calendar: adding days agrees with the calendar of the platform, and can be undone', () =>
  holds(500, days('1900-01-01', '2100-12-31'), fc.integer({ min: -2000, max: 2000 }), (day, n) => {
    const [y, m, d] = day.split('-').map(Number);
    const moved = addDays(day, n);
    assert.equal(moved, new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10));
    assert.ok(isDate(moved));
    assert.equal(addDays(moved, -n), day);
    assert.equal(weekdayOf(moved), ((((weekdayOf(day) - 1 + n) % 7) + 7) % 7) + 1);
  }));

test('calendar: the teaching weeks count on, and skip only weeks that are free from Monday to Friday', () => {
  const start = fc.nat(500).map((n) => addDays('2024-01-01', 7 * n)); // a Monday
  const breaks = fc.array(fc.tuple(fc.nat(150), fc.nat(40)), { maxLength: 4 });
  return holds(300, start, fc.integer({ min: 1, max: 20 }), breaks, (first, count, offsets) => {
    const free = offsets.map(([from, length]) => ({ from: addDays(first, from), to: addDays(first, from + length) }));
    const weeks = buildWeeks(first, count, free);
    assert.deepEqual(weeks.map((w) => w.n), Array.from({ length: count }, (_, i) => i + 1));
    const last = addDays(weeks.at(-1).monday, 6);
    for (let monday = first; monday <= last; monday = addDays(monday, 7)) {
      const n = weeks.find((w) => w.monday === monday)?.n;
      const taught = [0, 1, 2, 3, 4].map((i) => addDays(monday, i)).some((day) => !free.some((b) => b.from <= day && day <= b.to));
      assert.equal(n !== undefined, taught, monday);
      for (let i = 0; i < 7; i += 1) assert.equal(weekOf(addDays(monday, i), weeks), n);
      if (n) assert.deepEqual(weekDates(n, weeks), { from: monday, to: addDays(monday, 6) });
    }
  });
});

// --- keys ---

test('fold: folding twice changes nothing more', () =>
  holds(1000, fc.oneof(words, fc.string({ unit: 'binary' })), (text) => {
    assert.equal(fold(fold(text)), fold(text));
  }));

test('toKey: gives a key that is its own key, or nothing', () =>
  holds(1000, fc.oneof(key, words, fc.array(words, { maxLength: 4 }).map((parts) => parts.join('/'))), (text) => {
    const read = toKey(text);
    assert.match(read, /^(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,2})?$/);
    assert.equal(toKey(read), read);
  }));

test('toKey: case, diacritics and what separates the words do not change the key', () => {
  const word = fc.constantFrom(['sedinta', 'Ședință'], ['stiinta', 'ȘTIINȚĂ'], ['tinuta', 'ţinută'], ['atlas', 'Atlas'], ['2', '2']);
  const between = fc.constantFrom(' ', '  ', '-', ' - ', '.', '_', '\u00a0');
  const part = fc
    .tuple(fc.array(word, { minLength: 1, maxLength: 3 }), between)
    .map(([list, separator]) => ({ plain: list.map(([w]) => w).join('-'), written: list.map(([, w]) => w).join(separator) }));
  return holds(500, fc.array(part, { minLength: 1, maxLength: 3 }), (parts) => {
    assert.equal(toKey(parts.map((p) => p.written).join(' / ')), parts.map((p) => p.plain).join('/'));
  });
});
