import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { DRAFT_SCHEMA, draftToSource, instructions, isStatement, unclearTargets } from '../src/kb/draft.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { parseStatements } from '../src/kb/syntax.js';

const today = '2026-12-18';
const EMPTY = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], to: [] };
const SLOT = { date: null, week_from: null, week_to: null, weekday: null, start: null, end: null, groups: [] };
const change = (fields) => ({ ...EMPTY, ...fields });
const slot = (fields) => ({ ...SLOT, ...fields });
const read = (changes, questions = []) => draftToSource({ changes, questions }, { today });

test('draft: every field becomes the line an admin would have typed', () => {
  const all = change({
    verb: 'add',
    target: 'Atlas/Ședință',
    kind: 'event',
    when: [slot({ type: 'at', date: '2027-01-11', start: '10:00', end: '12:00', groups: ['101'] }), slot({ type: 'week', week_from: 13 }), slot({ type: 'weekly', weekday: 5, start: '09:00' }), slot({ type: 'tbd' })],
    where: ' Room  2 ',
    groups: ['101', '102/1'],
    certainty: 'tentative',
    until: '2027-01-22',
    points: 10,
    text: 'Bring the reports.\n\n  when: printed',
    note: 'First one.',
    urls: [{ label: 'Form', url: 'https://example.org/a?b=1' }, { label: '', url: 'https://example.org' }],
  });
  assert.equal(
    read([all, change({ verb: 'alias', target: 'atlas', to: ['New Office'] }), change({ verb: 'link', target: 'atlas', to: ['Orion'] })]).source,
    `add Atlas/Ședință
kind: event
when: mon 11.01.2027 10:00-12:00 (101)
when: week 13
when: every fri 09:00
when: tbd
where: Room 2
for: 101, 102/1
certainty: tentative
until: fri 22.01.2027
points: 10
text: Bring the reports.
  when: printed
note: First one.
url: Form = https://example.org/a?b=1
url: https://example.org

alias atlas
to: New Office

link atlas
to: orion`,
  );
});

test('draft: what a verb cannot take is left out, and the hour of a deadline may come as its end', () => {
  const when = [slot({ type: 'at', date: '2026-12-21', end: '17:00' })];
  assert.equal(read([change({ verb: 'cancel', target: '#3', kind: 'event', when, note: 'No room.' })]).source, 'cancel #3\nnote: No room.');
  assert.equal(read([change({ verb: 'retire', target: '#3', text: 'x' })]).source, 'retire #3');
  assert.equal(read([change({ verb: 'move', target: '#3', when })]).source, 'move #3\nwhen: mon 21.12.2026 17:00');
  assert.equal(read([change({ verb: 'move', target: '#3', when, text: 'x' })]).source, 'update #3\nwhen: mon 21.12.2026 17:00\ntext: x');
});

test('draft: a new day without an hour keeps the hour of the entry, when it has one hour', () => {
  const entries = [
    { lineage: 1, when: [{ type: 'weekly', weekday: 2, start: '14:00', end: '16:00' }] },
    { lineage: 2, when: [{ type: 'at', date: '2027-01-22', start: '17:00' }] },
    { lineage: 3, when: [{ type: 'at', date: '2027-01-22' }] },
    { lineage: 4, when: [{ type: 'weekly', weekday: 2, start: '14:00' }, { type: 'weekly', weekday: 3, start: '15:00' }] },
  ];
  const move = (target, ...when) => draftToSource({ changes: [change({ verb: 'move', target, when })], questions: [] }, { today, entries }).source;
  const friday = slot({ type: 'weekly', weekday: 5 });
  assert.equal(move('#1', friday), 'move #1\nwhen: every fri 14:00-16:00');
  assert.equal(move('#1', slot({ type: 'weekly', weekday: 5, start: '09:00' })), 'move #1\nwhen: every fri 09:00');
  assert.equal(move('#2', slot({ type: 'at', date: '2027-01-29' })), 'move #2\nwhen: fri 29.01.2027 17:00');
  assert.equal(move('#2', slot({ type: 'week', week_from: 3 })), 'move #2\nwhen: week 3');
  for (const target of ['#3', '#4', '#9', 'atlas/meeting']) assert.equal(move(target, friday), `move ${target}\nwhen: every fri`);
});

test('draft: a time with nothing in it is dropped, and so is the certainty every new entry has', () => {
  const when = [slot({ type: 'at', date: '2026-12-21' }), slot({ type: 'weekly' }), slot({ type: 'week' })];
  assert.equal(read([change({ verb: 'add', target: 'x', when, certainty: 'confirmed' })]).source, 'add x\nwhen: mon 21.12.2026');
  assert.equal(read([change({ verb: 'update', target: '#1', certainty: 'confirmed' })]).source, 'update #1\ncertainty: confirmed');
});

test('draft: no change is an empty text, and the questions are kept', () => {
  assert.deepEqual(read([], ['Which\nmeeting?', ' ']), { source: '', questions: ['Which meeting?'] });
});

test('draft: a value that is none, or that would read as something else, refuses the whole draft', () => {
  const bad = {
    'a day that does not exist': { when: [slot({ type: 'at', date: '2026-02-31' })] },
    'a date with a statement in it': { when: [slot({ type: 'at', date: '2026-12-21\nretire #1' })] },
    'a weekday that does not exist': { when: [slot({ type: 'weekly', weekday: 8 })] },
    'an hour that does not exist': { when: [slot({ type: 'at', date: '2026-12-21', start: '25:00' })] },
    'a script as a link': { urls: [{ label: 'x', url: 'javascript:alert(1)' }] },
    'a group with words': { groups: ['everyone'] },
    'nothing to add': {},
  };
  for (const [what, fields] of Object.entries(bad)) assert.equal(read([change({ verb: 'add', target: 'atlas/meeting', ...fields })]), undefined, what);
  assert.equal(read([change({ verb: 'add', target: '#12', text: 'x' })]), undefined); // only a key can be added to
  assert.equal(read([change({ verb: 'update', target: '///', text: 'x' })]), undefined);
  for (const junk of [undefined, null, {}, { changes: {} }, { changes: [{}], questions: [] }, { changes: [null], questions: [] }, { changes: [] }]) {
    assert.equal(draftToSource(junk, { today }), undefined, JSON.stringify(junk));
  }
});

// Whatever the model writes, one change is one statement with the verb it names: a value cannot add another.
test('draft: no text in a draft can become a statement of its own', () => {
  const nasty = fc.array(fc.constantFrom('add x/y', 'retire #1', 'text: a', 'to: b', '\n', '\n\n', '\r', '\u2028', ' ', 'a', '"', '= https://example.org', ',', '#1', '*when*: tbd'), { maxLength: 6 }).map((p) => p.join(''));
  const maybe = (a) => fc.option(a, { nil: null });
  const one = fc.record({
    verb: fc.constantFrom(...DRAFT_SCHEMA.properties.changes.items.properties.verb.enum),
    target: fc.oneof(fc.constantFrom('atlas/meeting', '#4', 'files'), nasty),
    kind: maybe(fc.constantFrom('event', 'rule')),
    when: fc.array(fc.record({ type: fc.constantFrom('at', 'week', 'weekly', 'tbd'), date: maybe(fc.oneof(fc.constant('2026-12-21'), nasty)), week_from: maybe(fc.nat(20)), week_to: maybe(fc.nat(20)), weekday: maybe(fc.nat(9)), start: maybe(fc.oneof(fc.constant('10:00'), nasty)), end: maybe(fc.constantFrom('12:00', '09:00')), groups: fc.array(fc.oneof(fc.constant('101'), nasty), { maxLength: 2 }) }), { maxLength: 2 }),
    where: maybe(nasty),
    groups: fc.array(fc.constantFrom('101', '102/1'), { maxLength: 2 }),
    certainty: maybe(fc.constantFrom('confirmed', 'tentative')),
    until: maybe(fc.oneof(fc.constant('2027-01-22'), nasty)),
    points: maybe(fc.double({ min: 0, max: 100 })),
    text: maybe(nasty),
    note: maybe(nasty),
    urls: fc.array(fc.record({ label: nasty, url: fc.oneof(fc.constant('https://example.org/x'), nasty) }), { maxLength: 2 }),
    to: fc.array(nasty, { maxLength: 2 }),
  });
  let accepted = 0;
  fc.assert(
    fc.property(fc.array(one, { minLength: 1, maxLength: 3 }), (changes) => {
      const out = read(changes);
      if (!out) return;
      accepted += 1;
      const { ops, errors } = parseStatements(out.source, { today });
      assert.deepEqual(errors, []);
      assert.deepEqual(ops.map((op) => op.verb.replace('update', 'move')), changes.map((c) => c.verb.replace('update', 'move')));
    }),
    { numRuns: 3000 },
  );
  assert.ok(accepted > 100, `only ${accepted} drafts were valid`);
});

test('instructions: say which day it is, the numbered weeks and the entries, but nothing an entry says', () => {
  const entry = { lineage: 12, key: 'atlas/meeting', kind: 'event', status: 'cancelled', when: [{ type: 'at', date: '2026-12-22', start: '14:00' }], where: 'SECRET PLACE', text: 'SECRET TEXT', urls: [{ label: 'x', url: 'https://example.org/SECRET' }], by: 'SECRET PERSON' };
  const text = instructions({ today, weeks: buildWeeks('2026-10-05', 2, []), entries: [entry], aliases: [{ form: 'New Office', key: 'atlas' }] });
  assert.match(text, /Today is 2026-12-18 Friday\. The next days: 2026-12-19 Saturday, /);
  assert.match(text, /week 2: 2026-10-12 to 2026-10-18/);
  assert.match(text, /New Office = atlas/);
  assert.match(text, /\n#12 atlas\/meeting \(event, cancelled\): tue 22\.12\.2026 14:00$/);
  assert.doesNotMatch(text, /SECRET/);
  assert.match(instructions({ today, weeks: [], entries: [], aliases: [] }), /The weeks are not numbered\.\nEntries:\n\(none yet\)$/);
});

test('unclearTargets: asks when the message could mean another entry, and only then', () => {
  const at = (date) => [{ type: 'at', date }];
  const entries = [
    { lineage: 1, key: 'atlas/meeting', when: [{ type: 'weekly', weekday: 5 }] },
    { lineage: 2, key: 'nova/sedinta', when: at('2027-01-11') },
    { lineage: 3, key: 'orion/meeting', when: at('2026-12-01') }, // over
    { lineage: 4, key: 'atlas/report-1' },
    { lineage: 5, key: 'atlas/report-2' },
    { lineage: 6, key: 'inventar' },
  ];
  const names = ['atlas', 'nova', 'orion'].map((key) => ({ form: key, key, exact: false }));
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, labelOf: (key) => key });
  const when = 'when: mon 04.01.2027';
  assert.deepEqual(ask('ședința se mută luni', `move #2\n${when}`), ['There is also atlas/meeting (#1). Did you mean nova/sedinta (#2)?']);
  assert.deepEqual(ask('the atlas meeting moves', `move #2\n${when}`), ['There is also atlas/meeting (#1). Did you mean nova/sedinta (#2)?']); // the wrong one
  assert.deepEqual(ask('the meeting moves', `move nova/sedinta\n${when}`).length, 1); // by its key
  assert.deepEqual(ask('raportul atlas se mută', `move #4\n${when}`), ['There is also atlas/report-2 (#5). Did you mean atlas/report-1 (#4)?']);
  for (const [text, source] of [
    ['ședința nova se mută luni', `move #2\n${when}`],
    ['the meeting #2 moves to monday', `move #2\n${when}`],
    ['both meetings are in room 4', 'update #1\nwhere: room 4\n\nupdate #2\nwhere: room 4'],
    ['raportul 2 atlas se mută', `move #5\n${when}`],
    ['inventarul se mută', `move #6\n${when}`],
    ['the meeting of the board', `add board/meeting\n${when}`],
    ['the meeting moves', `move #9\n${when}`],
  ]) assert.deepEqual(ask(text, source), [], text);
});

test('isStatement: tells the fixed form from a sentence', () => {
  for (const text of ['cancel #12', 'retire atlas/meeting', 'add atlas/meeting\nwhen: fri', 'add Atlas/Report 2\n*text:* x', '\n  Update #3\nnote: x', 'add atlas/meeting']) assert.equal(isStatement(text), true, text);
  for (const text of ['cancel the atlas meeting', 'the atlas meeting moves', 'Update: the meeting moved', 'add a meeting for atlas on 14/12', 'Note: bring a laptop', 'ședința atlas e luni\ntext: x']) assert.equal(isStatement(text), false, text);
});
