import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { DRAFT_SCHEMA, draftToSource, instructions, isLikeStatement, isStatement, unclearTargets } from '../src/kb/draft.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { parseStatements, VERBS } from '../src/kb/syntax.js';
import { createStore } from '../src/store/index.js';

const today = '2026-12-18';
const EMPTY = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] };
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

/** One change of entries that are saved, as the lines under its first one. */
const changed = (entries, fields) => draftToSource({ changes: [change({ verb: 'update', target: '#1', ...fields })], questions: [] }, { today, entries })?.source.split('\n').slice(1).join('\n');

test('draft: a new detail stands beside what the entry has, unless it replaces it', () => {
  const entry = { lineage: 1, key: 'canteen', kind: 'info', text: 'Lunch costs 25 lei. The soup is free.', groups: ['201'], urls: [{ label: 'Menu', url: 'https://example.org/menu' }] };
  const urls = [{ label: 'Card', url: 'https://example.org/card' }];
  const add = { text: 'Bring your own cup.', groups: ['202'], urls };
  assert.equal(changed([entry], add), 'for: 201, 202\ntext: Lunch costs 25 lei. The soup is free.\n  Bring your own cup.\nurl: Menu = https://example.org/menu\nurl: Card = https://example.org/card');
  assert.equal(changed([entry], { ...add, text: 'Lunch costs 30 lei.', replaces: true }), 'for: 202\ntext: The soup is free.\n  Lunch costs 30 lei.\nurl: Card = https://example.org/card');
  assert.equal(changed([entry], { text: 'Closed in August.', replaces: true }), 'text: Lunch costs 25 lei. The soup is free.\n  Closed in August.'); // nothing old speaks of it
  assert.equal(changed([entry], { text: 'the soup is free' }), 'text: Lunch costs 25 lei. The soup is free.');
  assert.equal(changed([entry], { text: '-' }), 'text: -');
  const hours = { lineage: 1, key: 'gym', kind: 'rule', text: 'Monday to Thursday 8-20. Closed on Saturday.' };
  assert.equal(changed([hours], { text: 'Open on Saturdays from 9 to 13. Monday to Thursday stays the same.' }), 'text: Monday to Thursday 8-20.\n  Open on Saturdays from 9 to 13. Monday to Thursday stays the same.');
  const office = { lineage: 1, key: 'office', kind: 'rule', text: 'Luni-joi 10:00-13:00. Vineri este închis. Intrarea e prin curte.' };
  assert.equal(changed([office], { text: 'Luni-vineri 9:00-14:00.', replaces: true }), 'text: Intrarea e prin curte.\n  Luni-vineri 9:00-14:00.');
  assert.equal(changed([{ ...office, text: 'Luni-joi 10:00-13:00. Programul e la intrare.' }], { text: 'Programul e luni-vineri 9:00-14:00.', replaces: true }), 'text: Luni-joi 10:00-13:00. Programul e la intrare.\n  Programul e luni-vineri 9:00-14:00.');
  assert.equal(changed([hours], { text: 'On Saturdays you can use the back door.' }), 'text: Monday to Thursday 8-20. Closed on Saturday.\n  On Saturdays you can use the back door.');
});

test('draft: an old text that may not be true any more is asked about', () => {
  const garage = { lineage: 1, key: 'garage', kind: 'rule', text: 'The garage closes at 22:00. Teams of three share a place.' };
  const questions = (fields, lang) => draftToSource({ changes: [change({ verb: 'update', target: '#1', ...fields })], questions: [] }, { today, entries: [garage], lang }).questions;
  for (const fields of [{ text: 'Open until 23:00 now.' }, { text: 'Open until 23:00 until the end of the month.' }, { text: 'Up to four people can share.' }, { text: 'Nobody needs a key any more.', replaces: true }]) assert.deepEqual(questions(fields), ['Is the old text of #1 still true? It stays before the new one.'], fields.text);
  for (const fields of [{ text: 'Keep the gate shut.' }, { text: 'Closed from 4 to 8 January.' }, { text: 'The garage closes at 23:00.', replaces: true }, { points: 5, replaces: true }]) assert.deepEqual(questions(fields), [], fields.text);
  assert.deepEqual(questions({ text: 'Open until 23:00 now.' }, 'ro'), ['Textul vechi de la #1 mai e valabil? Rămâne înaintea celui nou.']);
  const lift = { lineage: 1, key: 'lift', kind: 'info', text: 'Out of order.' };
  assert.equal(changed([lift], { text: 'It goes up to the third floor.', replaces: true }), 'text: It goes up to the third floor.'); // it said one thing
});

test('draft: a time for one group leaves the times of the others', () => {
  const weekly = (weekday, ...groups) => ({ type: 'weekly', weekday, start: '10:00', end: '12:00', ...(groups.length && { groups }) });
  const lab = { lineage: 1, key: 'chimie/laborator', kind: 'event', when: [weekly(1, '201', '202'), weekly(2, '203')] };
  const thursday = (...groups) => ({ when: [slot({ type: 'weekly', weekday: 4, start: '10:00', end: '12:00', groups })] });
  assert.equal(changed([lab], thursday('202')), 'when: every mon 10:00-12:00 (201)\nwhen: every tue 10:00-12:00 (203)\nwhen: every thu 10:00-12:00 (202)');
  assert.equal(changed([lab], thursday()), 'when: every thu 10:00-12:00');
  const tuesday = slot({ type: 'weekly', weekday: 2, start: '10:00', end: '12:00' }); // that of 203, which stays
  assert.equal(changed([lab], { when: [tuesday, ...thursday('201', '202').when] }), 'when: every tue 10:00-12:00 (203)\nwhen: every thu 10:00-12:00 (201, 202)');
  assert.equal(changed([lab], { groups: ['204'] }), 'for: 201, 202, 203, 204'); // and not only the new one
  const exam = { lineage: 1, key: 'chimie/examen', kind: 'event', when: [weekly(4)], groups: ['201'] };
  assert.equal(changed([exam], { ...thursday('202'), groups: ['202'] }), 'for: 201, 202'); // it comes at the time of the others
});

test('draft: a time that says too little or too much is put right', () => {
  const at = (date, start) => slot({ type: 'at', date, start });
  const friday = [{ type: 'weekly', weekday: 5, start: '14:00', end: '16:00' }];
  assert.equal(changed([{ lineage: 1, key: 'choir', kind: 'event', when: friday }], { when: [slot({ type: 'weekly', start: '15:00', end: '17:00' })] }), 'when: every fri 15:00-17:00');
  const deadline = { lineage: 1, key: 'essay', kind: 'deadline', when: [{ type: 'at', date: '2027-01-15' }] };
  assert.equal(changed([deadline], { when: [at('2027-01-22', '12:00'), at('2027-01-22', '12:00'), slot({ type: 'weekly', weekday: 5, start: '12:00' })] }), 'when: fri 22.01.2027 12:00');
  const lessons = [slot({ type: 'weekly', weekday: 5, start: '12:00' }), at('2027-01-22', '12:00'), at('2027-01-25', '12:00')];
  assert.equal(read([change({ verb: 'add', target: 'lessons', when: lessons })]).source, 'add lessons\nwhen: every fri 12:00\nwhen: mon 25.01.2027 12:00');
  const inWeek = { lineage: 1, key: 'concert', kind: 'event', when: [{ type: 'week', weekFrom: 14, weekTo: 14 }] };
  assert.equal(changed([inWeek], { when: [at('2027-01-22', '18:00'), slot({ type: 'week', week_from: 14 })] }), 'when: fri 22.01.2027 18:00');
  const rule = { lineage: 1, key: 'gym', kind: 'rule', text: 'The gym is on the ground floor.' };
  assert.equal(read([change({ verb: 'add', target: 'gym', kind: 'rule', when: [slot({ type: 'tbd' })], text: 'Bring a towel.' })]).source, 'add gym\nkind: rule\ntext: Bring a towel.');
  assert.equal(changed([rule], { when: [slot({ type: 'weekly', weekday: 6, start: '09:00', end: '13:00' })] }), 'text: The gym is on the ground floor.\n  every Saturday, 09:00-13:00'); // opening hours
  assert.equal(changed([{ ...rule, kind: 'info' }], { when: [slot({ type: 'weekly', weekday: 6, start: '09:00', end: '13:00' })] }), 'when: every sat 09:00-13:00');
});

test('draft: a time can last several days', () => {
  const lasts = (date_to) => read([change({ verb: 'add', target: 'x', when: [slot({ type: 'at', date: '2027-02-03', date_to, start: '09:00', end: '17:00' })] })])?.source;
  assert.equal(lasts('2027-02-05'), 'add x\nwhen: wed 03.02.2027 - fri 05.02.2027 09:00-17:00');
  assert.equal(lasts('2027-02-03'), 'add x\nwhen: wed 03.02.2027 09:00-17:00');
  assert.equal(lasts('2027-02-01'), undefined);
});

test('draft: a remark about one day stands beside those about other days', () => {
  const course = (note) => ({ lineage: 1, key: 'yoga', kind: 'event', when: [{ type: 'weekly', weekday: 2, start: '18:00' }], note });
  const two = 'Tuesday, 12 January, is off. On 19 January it is online.';
  assert.equal(changed([course(two)], { note: 'Tuesday, 26 January, starts at 20:00.' }), `note: ${two}\n  Tuesday, 26 January, starts at 20:00.`);
  assert.equal(changed([course(two)], { note: 'On 19 January it is in Room 2.' }), 'note: Tuesday, 12 January, is off.\n  On 19 January it is in Room 2.');
  assert.equal(changed([course(two)], { note: 'On 19 January it is online.' }), `note: ${two}`);
  assert.equal(changed([course(two)], { note: 'From now on in Room 2.', replaces: true }), 'note: From now on in Room 2.');
  assert.equal(changed([course(two)], { note: '-' }), 'note: -');
  assert.equal(changed([{ ...course('It may rain.'), when: [{ type: 'at', date: '2027-01-15' }] }], { note: 'Bring a coat.' }), 'note: Bring a coat.');
});

test('draft: a day given to what is always valid is not lost', () => {
  const office = { lineage: 1, key: 'office', kind: 'rule', text: 'Open from Monday to Friday.' };
  const day = { when: [slot({ type: 'at', date: '2026-12-24' })] };
  assert.equal(changed([office], { ...day, note: 'closed' }), 'note: Thursday, 24 December: closed');
  assert.equal(changed([office], { ...day, text: 'Closed on 24 December.' }), 'text: Open from Monday to Friday.\n  Closed on 24 December.');
  assert.equal(changed([office], { when: [slot({ type: 'weekly', weekday: 6 })], text: 'Also on Saturday.' }), 'text: Open from Monday to Friday.\n  Also on Saturday.');
});

test('draft: what is different for some days does not end or replace what goes on after them', () => {
  const office = { lineage: 1, key: 'canteen', kind: 'rule', text: 'Every day from 12 to 15.' };
  const until = '2027-01-08';
  assert.equal(changed([office], { until, text: 'Closed from 4 to 8 January.' }), 'text: Every day from 12 to 15.\n  Closed from 4 to 8 January.');
  assert.match(changed([{ ...office, until: '2027-01-05' }], { until, text: 'Closed from 4 to 8 January.' }), /^until: fri 08\.01\.2027\n/); // it had an end
  assert.equal(changed([office], { until, text: 'The card reader is broken.' }), 'until: fri 08.01.2027\ntext: Every day from 12 to 15.\n  The card reader is broken.');
  const course = { lineage: 1, key: 'yoga', kind: 'event', when: [{ type: 'weekly', weekday: 4, start: '16:00' }] };
  assert.equal(changed([course], { until: '2027-01-28', note: 'The last one is on 28 January.' }), 'until: thu 28.01.2027\nnote: The last one is on 28 January.');
  const once = [slot({ type: 'at', date: '2027-01-14', start: '17:00' })];
  assert.equal(changed([course], { when: once, note: 'On 14 January from 17 instead of 16.' }), 'note: On 14 January from 17 instead of 16.');
  assert.equal(changed([course], { when: once }), 'when: thu 14.01.2027 17:00'); // nothing says that it is one week
  assert.match(changed([course], { when: once, note: 'Only once, on 14 January from 17.', replaces: true }), /^when: thu 14\.01\.2027 17:00\n/);
});

test('draft: what the model repeats about an entry is no change', () => {
  const picnic = { lineage: 1, key: 'team/picnic-lake', kind: 'event', when: [{ type: 'at', date: '2027-05-15' }] };
  assert.equal(changed([picnic], { kind: 'info', points: 1 }), 'points: 1');
  assert.equal(changed([picnic], { kind: 'deadline' }), 'kind: deadline');
  assert.equal(changed([picnic], { where: 'the lake', text: 'Bring food.' }), 'text: Bring food.');
  assert.equal(changed([{ ...picnic, where: 'lake' }], { where: 'at the lake', points: 1 }), 'points: 1');
  assert.equal(changed([{ ...picnic, where: 'Sala de sport' }], { where: 'the sports hall', points: 1 }), 'points: 1');
  assert.equal(changed([{ ...picnic, where: 'Room 2' }], { where: 'at the lake', points: 1 }), 'where: at the lake\npoints: 1');
  assert.equal(read([change({ verb: 'add', target: 'picnic at the lake', where: 'the lake', text: 'Bring food.' })]).source, 'add picnic at the lake\ntext: Bring food.');
  assert.equal(read([change({ verb: 'add', target: 'library/closed', where: 'the library', when: [slot({ type: 'tbd' })] })]).source, 'add library/closed\nwhen: tbd');
});

test('draft: something that is off is cancelled, also when only its note says so', () => {
  const at = { lineage: 1, key: 'choir', kind: 'event', when: [{ type: 'at', date: '2027-01-15' }] };
  const weekly = { lineage: 2, key: 'yoga', kind: 'event', when: [{ type: 'weekly', weekday: 5 }] };
  const twice = { lineage: 3, key: 'oral', kind: 'event', when: [{ type: 'at', date: '2027-01-18' }, { type: 'at', date: '2027-01-19' }] };
  const note = (target, text, more) => draftToSource({ changes: [change({ verb: 'update', target, note: text, ...more })], questions: [] }, { today, entries: [at, weekly, twice] }).source;
  assert.equal(note('#1', 'Cancelled, the room is not free.'), 'cancel #1\nnote: Cancelled, the room is not free.');
  for (const text of ['S-a anulat.', 'Se anulează, nu mai vine nimeni.', 'It is cancelled because Ana is ill.']) assert.equal(note('#1', text), `cancel #1\nnote: ${text}`);
  for (const text of ['The bus is cancelled, come by yourselves.', 'Abonamentele vechi se anulează.', 'Cancelled for group 302.', 'Cancelled, but only the first hour.']) assert.match(note('#1', text), /^update /, text);
  for (const [target, text, more] of [['#1', 'It is not cancelled.'], ['#1', 'Nu se anulează.'], ['#1', 'Cancelled if it rains.'], ['#1', 'Dacă plouă, se anulează.'], ['#1', 'Cancellations until Friday.'], ['#1', 'Cancelled only for two hours.'], ['#1', 'Taxa de anulare este 50 de lei.'], ['#3', 'Cancelled, Ana is ill.'], ['#2', 'Cancelled, Ana is ill.'], ['#1', 'The old day is cancelled.', { when: [slot({ type: 'at', date: '2027-01-16' })] }], ['#2', 'Cancelled on 15 January.']]) assert.match(note(target, text, more), /^update /, text);
});

test('draft: two changes of one entry become one', () => {
  const changes = [change({ verb: 'move', target: '#1', where: 'Room 4', note: 'One.' }), change({ verb: 'cancel', target: '#2' }), change({ verb: 'fix', target: '#1', points: 5, note: 'Two.' })];
  assert.equal(read(changes).source, 'update #1\nwhere: Room 4\npoints: 5\nnote: One.\n  Two.\n\ncancel #2');
});

test('draft: a name for an entry is a name for its subject, or for its key when the subject has more', () => {
  const entries = [{ lineage: 1, key: 'canteen/menu' }, { lineage: 2, key: 'choir/concert' }, { lineage: 3, key: 'choir/rehearsal' }];
  const alias = (target) => draftToSource({ changes: [change({ verb: 'alias', target, to: ['x'] })], questions: [] }, { today, entries }).source;
  assert.equal(alias('#1'), 'alias canteen\nto: x');
  assert.equal(alias('#2'), 'alias choir/concert\nto: x');
});

test('draft: a new name has the diacritics it has in the message', () => {
  const name = (target, text) => draftToSource({ changes: [change({ verb: 'add', target, text: 'x' })], questions: [] }, { today, text }).source.split('\n')[0].slice(4);
  for (const [target, text, is] of [
    ['tabara-de-robotica', 'Nou: tabăra de robotică, 3-5 februarie', 'tabără de robotică'],
    ['Repetitia corului', 'REPETIȚIA CORULUI E JOI', 'Repetiția corului'],
    ['Meridian/vizita-stand-up', 'Vizită stand-up la Meridian', 'Meridian/vizită stand-up'],
    ['sedinta cu parintii', 'Ședința cu părinții e joi', 'ședință cu părinții'], // the basic form of a usual word
    ['tabără', 'tabăra e la munte', 'tabără'],
    ['welcome-breakfast', 'New: the welcome breakfast. Ședința rămâne.', 'welcome-breakfast'], // shown with a space anyway
    ['repetitia corului', 'repetitia corului e joi', 'repetitia corului'],
  ]) assert.equal(name(target, text), is, target);
});
test('draft: a new entry with only a place or a note says that as its text', () => {
  assert.equal(read([change({ verb: 'add', target: 'lost cards', where: 'second floor', note: 'Ask Ana.' })]).source, 'add lost cards\ntext: second floor\nnote: Ask Ana.');
  assert.equal(read([change({ verb: 'add', target: 'lost cards', note: 'Ask Ana.' })]).source, 'add lost cards\ntext: Ask Ana.');
});

test('draft: a subject in the other language is the one that is saved', () => {
  const entries = [{ lineage: 1, key: 'cantina', kind: 'rule', text: 'Se plătește cu cardul.' }, { lineage: 2, key: 'chimie/curs', kind: 'event', when: [{ type: 'weekly', weekday: 5 }] }];
  const names = ['cantina', 'chimie'].map((key) => ({ form: key, key, exact: false }));
  const add = (fields) => draftToSource({ changes: [change({ verb: 'add', ...fields })], questions: [] }, { today, entries, names }).source;
  assert.equal(add({ target: 'chemistry/exam', when: [slot({ type: 'tbd' })] }), 'add chimie/exam\nwhen: tbd');
  assert.equal(add({ target: 'canteen/payment', kind: 'rule', text: 'No cash.', certainty: 'confirmed' }), 'update #1\ntext: Se plătește cu cardul.\n  No cash.');
  assert.equal(add({ target: 'cafeteria', kind: 'rule', text: 'No cash.' }), 'update #1\ntext: Se plătește cu cardul.\n  No cash.');
  const badge = { lineage: 1, key: 'card', kind: 'rule', text: 'Se ia de la recepție.' };
  const same = { today, entries: [badge], names: [{ form: 'card', key: 'card', exact: false }] };
  const paper = { today, entries: [{ ...badge, key: 'hartie' }], names: [{ form: 'hartie', key: 'hartie', exact: false }] };
  // Two words of one language are two things.
  for (const [target, known] of [['legitimații', same], ['documente', paper]]) assert.match(draftToSource({ changes: [change({ verb: 'add', target, kind: 'rule', text: 'La birou.' })], questions: [] }, known).source, /^add /, target);
  assert.equal(add({ target: 'cantina/preturi', kind: 'rule', text: 'Meniul costă 25 lei.' }), 'add cantina/preturi\nkind: rule\ntext: Meniul costă 25 lei.');
  assert.equal(add({ target: 'physics/exam', text: 'x' }), 'add physics/exam\ntext: x');
});

test('draft: a time with nothing in it is dropped, and so is the certainty every new entry has', () => {
  const when = [slot({ type: 'at', date: '2026-12-21' }), slot({ type: 'weekly' }), slot({ type: 'week' })];
  assert.equal(read([change({ verb: 'add', target: 'x', when, certainty: 'confirmed' })]).source, 'add x\nwhen: mon 21.12.2026');
  assert.equal(read([change({ verb: 'update', target: '#1', certainty: 'confirmed' })]).source, 'update #1\ncertainty: confirmed');
});

test('draft: no change is an empty text, and the questions are kept', () => {
  assert.deepEqual(read([], ['Which\nmeeting?', ' ']), { source: '', own: '', questions: ['Which meeting?'] });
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

test('draft: a name with a comma in it would be read back as two, so the draft is refused', () => {
  const alias = (name) => read([change({ verb: 'alias', target: 'atlas', to: [name] })]);
  assert.equal(alias('Sala mare').source, 'alias atlas\nto: Sala mare');
  assert.equal(alias('Sala mare, etaj 2'), undefined);
});

// Whatever the model writes, one change is at most one statement with the verb it names: a value cannot add another.
test('draft: no text in a draft can become a statement of its own', async () => {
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
  // Two changes of one entry become one update.
  const isEdit = (c) => ['update', 'move', 'fix'].includes(c.verb) && c.target.trim().startsWith('#');
  const isAgain = (c, n, all) => isEdit(c) && all.slice(0, n).some((d) => isEdit(d) && d.target.trim() === c.target.trim());
  const verbs = (list) => list.map(({ verb }) => verb.replace(/update|fix/, 'move'));
  let accepted = 0;
  await fc.assert(
    fc.property(fc.array(one, { minLength: 1, maxLength: 3 }), (changes) => {
      const out = read(changes);
      if (!out) return;
      accepted += 1;
      const { ops, errors } = parseStatements(out.source, { today });
      assert.deepEqual(errors, []);
      assert.deepEqual(verbs(ops), verbs(changes.filter((c, n, all) => !isAgain(c, n, all))));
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
  const breaks = [{ from: '2026-10-12', to: '2026-10-18' }];
  assert.match(instructions({ today, weeks: buildWeeks('2026-10-05', 2, breaks), entries: [], aliases: [] }), /week 1: 2026-10-05 to 2026-10-11; break: 2026-10-12 to 2026-10-18; week 2: 2026-10-19 to /);
  assert.match(text, /\n#12 atlas\/meeting \(event, cancelled\): tue 22\.12\.2026 14:00$/);
  assert.doesNotMatch(text, /SECRET/);
  assert.match(instructions({ today, weeks: [], entries: [], aliases: [] }), /The weeks are not numbered\.\nEntries:\n\(none yet\)$/);
});

test('instructions: when there are too many entries, the oldest that have passed are left out first', () => {
  const entry = (lineage, fields) => ({ lineage, key: `thing-${lineage}`, kind: 'event', status: 'active', ...fields });
  const shown = (entries) => [...instructions({ today, weeks: buildWeeks('2026-10-05', 1, []), entries, aliases: [] }).matchAll(/^#(\d+) /gm)].map((m) => Number(m[1]));
  const old = [entry(1), entry(2, { when: [{ type: 'weekly', weekday: 5 }] }), entry(3, { until: '2026-12-17' }), entry(4, { when: [{ type: 'week', weekFrom: 1, weekTo: 1 }] })];
  const many = (date) => Array.from({ length: 200 }, (_, n) => entry(n + 5, { when: [{ type: 'at', date }] }));
  const from = (first) => Array.from({ length: 205 - first }, (_, n) => n + first);
  assert.deepEqual(shown([...old, ...many('2026-12-17')]), [1, 2, ...from(7)]);
  assert.deepEqual(shown([...old, ...many('2026-12-18')]), from(5)); // too few have passed, so the newest stay
  assert.deepEqual(shown([...old, ...many('2026-12-17')].slice(-200)), from(5)); // there is room for all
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
    { lineage: 7, key: 'atlas/vacanta', when: [{ type: 'at', date: '2026-12-01', dateTo: '2026-12-30' }] }, // not over
    { lineage: 8, key: 'nova/vacanta' },
  ];
  const names = ['atlas', 'nova', 'orion'].map((key) => ({ form: key, key, exact: false }));
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, calendar: { weeks: [], breaks: [] }, labelOf: (key) => key });
  const when = 'when: tbd';
  assert.deepEqual(ask('ședința se mută luni', `move #2\n${when}`), ['There is also atlas/meeting (#1). Did you mean nova/sedinta (#2)?']);
  assert.deepEqual(ask('the atlas meeting moves', `move #2\n${when}`), ['There is also atlas/meeting (#1). Did you mean nova/sedinta (#2)?']); // the wrong one
  assert.deepEqual(ask('the meeting moves', `move nova/sedinta\n${when}`).length, 1); // by its key
  assert.deepEqual(ask('vacanța se mută', `move #8\n${when}`), ['There is also atlas/vacanta (#7). Did you mean nova/vacanta (#8)?']);
  assert.deepEqual(ask('raportul atlas se mută', `move #4\n${when}`), ['There is also atlas/report-2 (#5). Did you mean atlas/report-1 (#4)?']);
  for (const [text, source] of [
    ['ședința nova se mută luni', `move #2\n${when}`],
    ['the meeting #2 moves to monday', `move #2\n${when}`],
    ['both meetings are in room 4', 'update #1\nwhere: room 4\n\nupdate #2\nwhere: room 4'],
    ['raportul 2 atlas se mută', `move #5\n${when}`],
    ['inventarul se mută', `move #6\n${when}`],
    ['the meeting of the board', 'add board/meeting\ntext: x'],
    ['the meeting moves', `move #9\n${when}`],
  ]) assert.deepEqual(ask(text, source), [], text);
});

test('unclearTargets: an entry is over when its numbered week has passed', () => {
  const calendar = { weeks: buildWeeks('2026-10-05', 14, []), breaks: [] }; // today is in week 11
  const names = ['fizica', 'chimie'].map((key) => ({ form: key, key, exact: false }));
  const ask = (when) => {
    const entries = [{ lineage: 1, key: 'fizica/examen', when }, { lineage: 2, key: 'chimie/examen', when: [{ type: 'at', date: '2027-01-20' }] }];
    return unclearTargets('the exam moves to 21 January', 'move #2\nwhen: 21.01.2027', { today, entries, names, calendar, labelOf: (key) => key });
  };
  const week = (weekFrom, weekTo = weekFrom) => ({ type: 'week', weekFrom, weekTo });
  const ASKED = ['There is also fizica/examen (#1). Did you mean chimie/examen (#2)?'];
  for (const when of [[week(10)], [week(9), week(10)], [week(10), { type: 'at', date: '2026-12-17' }]]) assert.deepEqual(ask(when), [], JSON.stringify(when));
  for (const when of [[week(11)], [week(10, 11)], [week(30)], [week(10), week(30)]]) assert.deepEqual(ask(when), ASKED, JSON.stringify(when)); // week 30 has no dates
});

test('unclearTargets: one of several times that a change leaves out is asked about', () => {
  const weekly = (weekday, group) => ({ type: 'weekly', weekday, start: '18:00', ...(group && { groups: [group] }) });
  const entries = [
    { lineage: 1, key: 'volei', kind: 'event', when: [weekly(1), weekly(3)] },
    { lineage: 2, key: 'chimie', kind: 'event', when: [weekly(1, '101'), weekly(2, '102')] },
    { lineage: 3, key: 'examen', kind: 'event', when: [{ type: 'at', date: '2027-01-14' }, { type: 'at', date: '2027-01-20' }] },
  ];
  const names = entries.map(({ key }) => ({ form: key, key, exact: false }));
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, calendar: { weeks: [], breaks: [] }, labelOf: (key) => key });
  for (const [text, source, asked] of [
    ['volei miercuri la 19', 'update #1\nwhen: every wed 19:00', 'Should volei (#1) no longer be every Monday, 18:00? Your message does not say so.'],
    ['voleiul de luni se muta joi', 'update #1\nwhen: every thu 18:00', 'Should volei (#1) no longer be every Wednesday, 18:00? Your message does not say so.'],
    ['volei doar miercuri', 'update #1\nwhen: every wed 18:00'],
    ['luni nu mai e volei', 'update #1\nwhen: every wed 18:00'],
    ['volei se muta martea si joia', 'update #1\nwhen: every tue 18:00\nwhen: every thu 18:00'], // all of it
    ['volei la 20', 'update #1\nwhen: every mon 20:00\nwhen: every wed 20:00'],
    ['volei e in sala mare', 'update #1\nwhere: sala mare'],
    ['chimie cu 102 se muta joi', 'update #2\nwhen: every mon 18:00 (101)\nwhen: every thu 18:00 (102)'],
    ['examenul din 14 se muta pe 15', 'update #3\nwhen: 15.01', 'Should examen (#3) no longer be Wednesday, 20 January 2027? Your message does not say so.'],
  ]) assert.deepEqual(ask(text, source), asked ? [asked] : [], text);
});

test('unclearTargets: a day that is not in the message is asked about', () => {
  const entries = [
    { lineage: 1, key: 'atlas/meeting', kind: 'event', when: [{ type: 'weekly', weekday: 5 }] },
    { lineage: 2, key: 'algebra/examen', kind: 'event', when: [{ type: 'at', date: '2027-01-20' }] },
    { lineage: 3, key: 'fair', kind: 'event', when: [{ type: 'at', date: '2027-02-26', dateTo: '2027-02-28' }] },
  ];
  const names = ['atlas', 'algebra', 'fair'].map((key) => ({ form: key, key, exact: false }));
  const calendar = { weeks: buildWeeks('2026-10-05', 14, [{ from: '2026-12-21', to: '2027-01-03' }]), breaks: [] };
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, calendar, labelOf: (key) => key });
  const wrong = (day) => `Is ${day} right? Your message does not name it.`;
  for (const [text, source, asked] of [
    ['new: the camp, 8-12 February', 'add camp\nwhen: 08.02 - 12.02'],
    ['new: the camp, 8-12 February', 'add camp\nwhen: 09.02 - 13.02', wrong('Tuesday, 9 February 2027')],
    ['new: the camp, 8-12 February', 'add camp\nwhen: 08.02 - 21.02', wrong('Sunday, 21 February 2027')],
    ['new: the camp, 18 January to 5 February', 'add camp\nwhen: 18.01 - 15.02', wrong('Monday, 15 February 2027')],
    ['nou: lift, 12 ianuarie. algebra se muta pe 14 ianuarie, 14:00-15:00', 'add lift\nwhen: 12.01\n\nmove #2\nwhen: 15.01 14:00-15:00', wrong('Friday, 15 January 2027')], // 15 is an hour
    ['nou: lift, 12 ianuarie. algebra se muta vieri', 'add lift\nwhen: 12.01\n\nmove #2\nwhen: 25.12'],
    ['algebra din 20 ianuarie se muta maine', 'move #2\nwhen: 19.12'],
    ['algebra se muta pe 21 ianuarie', 'move #2\nwhen: 22.01', 'Is the date right? Your message names 21 January 2027.'], // one question about it
    ['algebra din 20 ianuarie tine si a doua zi', 'move #2\nwhen: 20.01 - 21.01', wrong('Thursday, 21 January 2027')],
    ['the fair of 26 February opens at 9', 'move #3\nwhen: 26.02 - 28.02 09:00'],
    ['algebra in week 13', 'move #2\nwhen: week 13'],
    ['algebra in week 13', 'move #2\nwhen: week 12', wrong('week 12 (4-10 January 2027)')],
    ['algebra in saptamana 11-17 ianuarie', 'move #2\nwhen: week 13'],
    ['new: yoga is at 18', 'add yoga\nwhen: every wed 18:00', 'Which day is it? Your message does not name one.'],
    ['new: yoga mon and wed at 18', 'add yoga\nwhen: every mon 18:00\nwhen: every wed 18:00'],
    ['new: yoga from Monday to Wednesday at 18', 'add yoga\nwhen: every mon 18:00\nwhen: every tue 18:00\nwhen: every wed 18:00'],
    ['new: yoga every morning at 7', `add yoga\n${['mon', 'tue', 'wed', 'thu', 'fri'].map((day) => `when: every ${day} 07:00`).join('\n')}`],
    ['new: yoga every Monday at 18', 'add yoga\nwhen: every tue 18:00', 'Is the day right? Your message names Monday.'],
    ['new: yoga daily at 7, not on Sunday', `add yoga\n${['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => `when: every ${day} 07:00`).join('\n')}`],
    ['the atlas meeting is at 9', 'move #1\nwhen: every fri 09:00'],
    ['the atlas meeting of friday moves, from now on it is on tuesdays', 'move #1\nwhen: every tue 09:00'],
    // a numbered week in every way of writing it, and the last one of several
    ['algebra in saptamanile 13-14', 'move #2\nwhen: week 13-14'],
    ['algebra in saptamanile 13-14', 'move #2\nwhen: week 12-14', wrong('weeks 12-14 (4-24 January 2027)')],
    ['algebra in saptamana 12-13', 'move #2\nwhen: week 12-14', wrong('weeks 12-14 (4-24 January 2027)')],
    ['algebra in săpt. 13', 'move #2\nwhen: week 12', wrong('week 12 (4-10 January 2027)')],
    ['algebra in a 13-a săptămână', 'move #2\nwhen: week 12', wrong('week 12 (4-10 January 2027)')],
    ['algebra in the 13th week', 'move #2\nwhen: week 12', wrong('week 12 (4-10 January 2027)')],
    ['nou: colocviu in saptamanile 12 si 14', 'add colocviu\nwhen: week 12\nwhen: week 13', wrong('week 13 (11-17 January 2027)')],
    // "weekly" does not say on which day
    ['new: weekly book club at 18:30', 'add book club\nwhen: every wed 18:30', 'Which day is it? Your message does not name one.'],
    ['nou: cenaclu in fiecare saptamana, la 18:00', 'add cenaclu\nwhen: every wed 18:00', 'Which day is it? Your message does not name one.'],
    ['nou: yoga in weekend, la 10:00', 'add yoga\nwhen: every sat 10:00\nwhen: every sun 10:00'],
    // short names of the days
    ['nou: chitară, Ma și J, 18:00-19:30', 'add chitară\nwhen: every tue 18:00-19:30\nwhen: every thu 18:00-19:30'],
    ['new: stand-up, Mon-Thu at 9:15', `add stand-up\n${['mon', 'tue', 'wed', 'thu'].map((day) => `when: every ${day} 09:15`).join('\n')}`],
    ['new: guitar, Weds 18:00-19:30', 'add guitar\nwhen: every wed 18:00-19:30'],
    ['nou: consultatii mierc. 12:00-13:00', 'add consultatii\nwhen: every wed 12:00-13:00'],
    ['nou: yoga la 18:00, in Sala D', 'add yoga\nwhen: every wed 18:00\nwhere: Sala D', 'Which day is it? Your message does not name one.'],
    // March is no Tuesday, a month no Monday, and a day named twice is one
    ['nou: tabara, 8-12 martie', 'add tabara\nwhen: 09.03 - 12.03', wrong('Tuesday, 9 March 2027')],
    ['nou: inot, joia la 17:00, 100 de lei pe lună', 'add inot\nwhen: every fri 17:00', 'Is the day right? Your message names Thursday.'],
    ['atlas se muta joi: de acum e in fiecare joi, la 18:00', 'move #1\nwhen: every wed 18:00', 'Is the day right? Your message names Thursday.'],
    ['nou: cenaclu săptămânal din 4 martie, la 18:00', 'add cenaclu\nwhen: every thu 18:00'],
    // the number of a room is no day of the month
    ['new: Room 1 is closed in February', 'add room 1\nwhen: 01.02 - 28.02'],
  ]) assert.deepEqual(ask(text, source), asked ? [asked] : [], `${text} | ${source}`);
});

test('unclearTargets: an address that a new text leaves out is asked about', () => {
  const entries = [
    { lineage: 1, key: 'support', kind: 'info', text: 'Write to help@example.org or call 214.' },
    { lineage: 2, key: 'badges', kind: 'info', text: 'Write to it@example.org. The form is at https://example.org/f.' },
    { lineage: 3, key: 'lift', kind: 'info' },
  ];
  const names = entries.map(({ key }) => ({ form: key, key, exact: false }));
  const ask = (source) => unclearTargets('new numbers for support, badges and lift', source, { today, entries, names, calendar: { weeks: [], breaks: [] }, labelOf: (key) => key });
  assert.deepEqual(ask('update #1\ntext: Call 230.'), ['Should help@example.org go from support (#1)? The new text does not have it.']);
  assert.deepEqual(ask('update #2\ntext: The form: https://example.org/f'), ['Should it@example.org go from badges (#2)? The new text does not have it.']);
  assert.deepEqual(ask('update #3\ntext: Write to it@example.org.'), []);
  for (const kept of ['text: Call 230 or write to help@example.org.', 'text: Write to new@example.org.', 'text: Use the form.\nurl: Form = https://example.org/help', 'note: Call 230.']) assert.deepEqual(ask(`update #1\n${kept}`), [], kept);
});

test('unclearTargets: the subject alone, the day and the words of a message say which entry it is', () => {
  const at = (date) => [{ type: 'at', date }];
  const entries = [
    { lineage: 1, key: 'nova/meeting', kind: 'event', when: at('2027-01-12'), where: 'Room 5' },
    { lineage: 2, key: 'nova/workshop', kind: 'event', when: at('2027-01-20') },
    { lineage: 3, key: 'chimie/examen', kind: 'event', when: at('2027-01-19'), text: 'Fără telefoane.' },
    { lineage: 4, key: 'fizica/examen', kind: 'event', when: at('2027-01-27') },
    { lineage: 5, key: 'laborator', kind: 'rule', text: 'În laborator se poartă mănuși.' },
    { lineage: 6, key: 'nova/audit', kind: 'info', when: at('2026-12-01') }, // over
    { lineage: 7, key: 'gimnastica', kind: 'event', when: at('2027-02-10') },
  ];
  const names = ['nova', 'chimie', 'fizica'].map((key) => ({ form: key, key, exact: false }));
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, calendar: { weeks: [], breaks: [] }, labelOf: (key) => key });
  for (const [text, source, asked] of [
    ['nova is at 3 pm now', 'move #1\nwhen: 12.01 15:00', 'There is also nova/workshop (#2). Did you mean nova/meeting (#1)?'],
    ['the exam on the 19th is in room 4', 'move #3\nwhere: room 4'],
    ['the exam moves to the 27th', 'move #3\nwhen: 27.01', 'There is also fizica/examen (#4). Did you mean chimie/examen (#3)?'],
    ['the exmaen at chemistry is in room 4', 'move #3\nwhere: room 4'],
    ['the new piano arrives on 14 January', 'move #1\nwhen: 14.01', 'Is this about nova/meeting (#1)? Your message does not name it.'],
    ['telefoanele raman acasa', 'update #3\nnote: x'], // a word of its text
    ['the nova workshop moves to 21 January', 'move #2\nwhen: 20.01 10:00', 'Is the date right? Your message names 21 January 2027.'],
    ['the nova workshop moves from 20 to 21 January', 'move #2\nwhen: 21.01'],
    ['the nova workshop is on friday', 'move #2\nwhen: 15.01'], // the model counts the days, and can mean another Friday
    ['mănușile se iau de la intrare', 'add manusi\ntext: Se iau de la intrare.', 'Should this be something new beside laborator (#5)? It says something about the same.'],
    ['laboratorul are program nou', 'add laborator/program\nkind: rule\ntext: Zilnic.', 'Should this be something new beside laborator (#5)? It says something about the same.'],
    ['the nova contract is signed', 'add nova/contract\ntext: Signed.'],
    ['New: the nova workshop is on 20 January', 'move #2\nwhen: 20.01', 'Should this change nova/workshop (#2)? Your message says that it is new.'],
    ['Nou: ghidul. Examenul la chimie e in sala 4', 'add ghid\ntext: x\n\nmove #3\nwhere: sala 4'],
    ['#4 is in room 4', 'move #3\nwhere: room 4', 'Is this about chimie/examen (#3)? Your message names #4.'],
    ['#3 is in room 4', 'move #3\nwhere: room 4'],
    ['the laboratory is closed from 1 to 3 February', 'add laborator/closed\nwhen: 1-3 feb'],
    ['the chemistry exam on the 19th', 'add chimie/examen\nwhen: 19.01', 'There is already chimie/examen (#3). Is this another one?'],
    ['the laboratory: no food', 'add laborator\nkind: info\ntext: No food.', 'There is already laborator (#5). Is this another one?'],
    ['mănușile se iau de la intrare', 'add laborator\ntext: Se iau de la intrare.', 'There is already laborator (#5). Is this another one?'], // and only once
    ['the nova audit is on 21 January', 'add nova/audit\nwhen: 21.01'],
    ['the contest is on 27 and 28 febriary', 'add contest\nwhen: 27-28 feb'],
    ['add a call with the supplier at 4 pm', 'add call\nwhen: 18.12 16:00', 'Which day is it? Your message does not name one.'],
    ['a call with the supplier tmrw at 4 pm', 'add call\nwhen: 19.12 16:00'],
    ['a call with the supplier in two weeks', 'add call\nwhen: 01.01 16:00'], // it does, in its own way
    ['the nova workshop starts at 4 pm', 'move #2\nwhen: 20.01 16:00'], // the day it has
    ['the nova workshop and the nova meeting are confirmed', 'update #1\nwhen: 12.01\ncertainty: confirmed\n\nupdate #2\nwhen: week 13\ncertainty: confirmed', 'Which day is it? Your message does not name one.'],
    ['the nova workshop is in week 13', 'move #2\nwhen: week 13'],
    ['the nova workshop is in the courtyard', 'move #2\nwhere: curte', 'Is the place "curte"? Your message does not say so.'],
    ['the nova workshop is in Room 2', 'move #2\nwhere: Sala 2', 'Is the place "Sala 2"? Your message does not say so.'],
    ['workshopul nova e in amfitatrul B', 'move #2\nwhere: Amfiteatrul B'],
    ['workshopul nova e in sala 315', 'move #2\nwhere: Sala 351', 'Is the place "Sala 351"? Your message does not say so.'],
    ['workshopul nova e in sala 12', 'move #2\nwhere: Sala 21', 'Is the place "Sala 21"? Your message does not say so.'],
    ['workshopul nova e la 10 in sala 12', 'move #2\nwhere: Sala 12'],
    ['workshopul nova e la etajul doi', 'move #2\nwhere: Etajul 2'],
    ['workshopul nova e in amf B', 'move #2\nwhere: Amfiteatrul B'],
    ['workshopul nova e la biroul Ioanei', 'move #2\nwhere: birou, la Ioana'],
    ['the nova workshop has no place any more', 'update #2\nwhere: -'],
    ['the chemistry exam is in room 4', 'move #7\nwhere: room 4', 'Is this about gimnastica (#7)? Your message does not name it.'], // it names another one
    ['the gymnastics is in room 4', 'move #7\nwhere: room 4'], // which can be its name in the other language
    ['it moves to Room 8', 'move #1\nwhere: Room 8', 'Is this about nova/meeting (#1)? Your message does not name it.'], // the room is the new one
    ['the 20th is off', 'update #2\nnote: Not on 20 January.', 'Is this about nova/workshop (#2)? Your message does not name it.'], // more can be on that day
    ['we meet on tuesday at 11', 'move #1\nwhen: 12.01 11:00'],
    ['the nova workshop is on 20 January and not on the 21st', 'update #2\nnote: Not on 21 January.'],
    ['chimie: closed from 24 December. The nova workshop is on 20 January', 'update #5\ntext: Closed from 24 December.\n\nmove #2\nwhen: 20.01', 'Is this about laborator (#5)? Your message does not name it.'], // the 24th is told, so no question about the date
    ['the knitting evening is on 20 January', 'add seară de tricotat\nwhen: 20.01', 'Is "seară de tricotat" the right name? Your message does not say it, and a question finds the entry by its name.'],
    ['first aid course on 28 January', 'add curs de prim ajutor\nwhen: 28.01', 'Is "curs de prim ajutor" the right name? Your message does not say it, and a question finds the entry by its name.'],
    ['vizita la fabrcia e pe 21 ianuarie', 'add vizită la fabrică\nwhen: 21.01'],
    ['the kitchen: everybody washes their own cup', 'add bucătărie/regulă\ntext: Everybody washes their own cup.'],
    ['garage open till 23 now', 'add parcare/program\ntext: Open till 23.'],
  ]) assert.deepEqual(ask(text, source), asked ? [asked] : [], text);
});

test('unclearTargets: two days in a change are not read as all the days between them, nor the end of the month as its days', () => {
  const at = (date) => [{ type: 'at', date }];
  const entries = [
    { lineage: 1, key: 'atlas/meeting', kind: 'event', when: [{ type: 'weekly', weekday: 1, start: '10:00' }] },
    { lineage: 2, key: 'nova/meeting', kind: 'event', when: [{ type: 'weekly', weekday: 3, start: '10:00' }] },
    { lineage: 3, key: 'orion/review', kind: 'event', when: at('2027-01-20') },
    { lineage: 4, key: 'nova/review', kind: 'event', when: at('2027-01-21') },
    { lineage: 5, key: 'atlas/report', kind: 'deadline', when: at('2026-12-23') },
    { lineage: 6, key: 'nova/report', kind: 'deadline', when: at('2027-02-10') },
    { lineage: 7, key: 'volei', kind: 'event', when: at('2027-01-08') },
    { lineage: 8, key: 'atlas/trip', kind: 'event', when: at('2026-12-20') },
    { lineage: 9, key: 'nova/trip', kind: 'event', when: at('2026-12-26') },
  ];
  const names = ['atlas', 'nova', 'orion', 'volei'].map((key) => ({ form: key, key, exact: false }));
  const ask = (text, source) => unclearTargets(text, source, { today, entries, names, calendar: { weeks: [], breaks: [] }, labelOf: (key) => key });
  const lost = (day) => `Is the date right? Your message names ${day} January 2027.`;
  const REPORT = 'There is also nova/report (#6). Did you mean atlas/report (#5)?';
  for (const [text, source, asked] of [
    ['Voleiul e pe 12.01 si 14.01', 'move #7\nwhen: 14.01', lost(12)],
    ['Volei is on 12.01 and 14.01', 'move #7\nwhen: 14.01', lost(12)],
    ['Voleiul e pe 12.01 si 14.01', 'move #7\nwhen: 12.01\nwhen: 14.01'],
    ['Voleiul e pe 11 sau pe 13 ianuarie', 'move #7\nwhen: 11.01', lost(13)],
    ['Voleiul e pe 14 - 16', 'move #7\nwhen: 16.01', lost(14)],
    ['Atlas meeting is on Friday 8 after dinner', 'move #1\nwhen: 25.12 20:00'], // the 8 is an hour
    ['The report moves to the end of the month', 'move #5\nwhen: 31.12', REPORT],
    ['Raportul se mută la sfârșitul lunii', 'move #5\nwhen: 31.12', REPORT],
    // The meeting on Wednesday and the review on the 21st are only between the two days.
    ['The meeting moves from Monday to Thursday', 'move #1\nwhen: every thu 10:00'],
    ['Ședința se mută de luni până joi', 'move #1\nwhen: every thu 10:00'],
    ['The review moves from 20.01 to 22.01', 'move #3\nwhen: 22.01'],
    ['The trip this weekend moves to next weekend', 'move #8\nwhen: 26.12'],
    // The words of the message are still there for the name.
    ['End of the month: work from home', 'add end of month\ntext: Work from home.'],
    ['Restul lunii: se lucrează de acasă', 'add restul lunii\ntext: Se lucrează de acasă.'],
  ]) assert.deepEqual(ask(text, source), asked ? [asked] : [], text);
});

test('unclearTargets: the questions are in the language of the reader', () => {
  const entries = [
    { lineage: 1, key: 'atlas/meeting', kind: 'event', when: [{ type: 'weekly', weekday: 1, start: '10:00' }, { type: 'weekly', weekday: 3, start: '10:00' }] },
    { lineage: 2, key: 'orion/meeting', kind: 'event', when: [{ type: 'at', date: '2027-01-20' }] },
    { lineage: 3, key: 'laborator', kind: 'rule', text: 'În laborator se poartă mănuși.' },
    { lineage: 4, key: 'suport', kind: 'info', text: 'Scrie la ana@example.org sau la dan@example.org.' },
  ];
  const names = ['atlas', 'orion', 'suport'].map((key) => ({ form: key, key, exact: false }));
  const calendar = { weeks: buildWeeks('2026-10-05', 14, [{ from: '2026-12-21', to: '2027-01-03' }]), breaks: [] };
  const ask = (text, source, lang) => unclearTargets(text, source, { today, entries, names, calendar, labelOf: (key) => key, lang });
  for (const [text, source, romanian, english] of [
    ['mănușile se iau de la intrare', 'add manusi\ntext: Se iau de la intrare.', 'Să fie ceva nou, pe lângă laborator (#3)? Acolo scrie ceva despre același lucru.', 'Should this be something new beside laborator (#3)? It says something about the same.'],
    ['the knitting evening is on 20 January', 'add seară de tricotat\nwhen: 20.01', 'E bun numele "seară de tricotat"? Nu apare în mesajul tău, iar o întrebare găsește informația după nume.', 'Is "seară de tricotat" the right name? Your message does not say it, and a question finds the entry by its name.'],
    ['ședința orion e în curte', 'move #2\nwhere: Sala 4', 'Locul e "Sala 4"? Mesajul tău nu spune asta.', 'Is the place "Sala 4"? Your message does not say so.'],
    ['în laborator nu se mănâncă', 'add laborator\ntext: Nu se mănâncă.', 'Există deja laborator (#3). Vrei să adaugi încă ceva cu același nume?', 'There is already laborator (#3). Is this another one?'],
    ['ședința orion se mută pe 21 ianuarie', 'move #2\nwhen: 22.01', 'Data e bună? Mesajul tău spune 21 ianuarie 2027.', 'Is the date right? Your message names 21 January 2027.'],
    ['nou: yoga în fiecare vineri la 18', 'add yoga\nwhen: every thu 18:00', 'Ziua e bună? Mesajul tău spune vineri.', 'Is the day right? Your message names Friday.'],
    ['nou: tabăra, 8-12 februarie', 'add tabăra\nwhen: 09.02 - 13.02', 'E corect marți, 9 februarie 2027? Mesajul tău nu spune asta.', 'Is Tuesday, 9 February 2027 right? Your message does not name it.'],
    ['ședința orion e în săptămâna 13', 'move #2\nwhen: week 12', 'E corect săptămâna 12 (4-10 ianuarie 2027)? Mesajul tău nu spune asta.', 'Is week 12 (4-10 January 2027) right? Your message does not name it.'],
    ['nou: yoga la 18', 'add yoga\nwhen: every wed 18:00', 'În ce zi? Mesajul tău nu spune niciuna.', 'Which day is it? Your message does not name one.'],
    ['ședința atlas e miercuri la 11', 'move #1\nwhen: every wed 11:00', 'atlas/meeting (#1) să nu mai fie în fiecare luni, ora 10:00? Mesajul tău nu spune asta.', 'Should atlas/meeting (#1) no longer be every Monday, 10:00? Your message does not say so.'],
    ['suport: scrie la ana@example.org', 'update #4\ntext: Scrie la ana@example.org.', 'Să dispară dan@example.org de la suport (#4)? Textul nou nu o mai are.', 'Should dan@example.org go from suport (#4)? The new text does not have it.'],
    ['suport: sună la 230', 'update #4\ntext: Sună la 230.', 'Să dispară ana@example.org, dan@example.org de la suport (#4)? Textul nou nu le mai are.', 'Should ana@example.org, dan@example.org go from suport (#4)? The new text does not have it.'],
    ['Nou: ședința orion e pe 20 ianuarie', 'move #2\nwhen: 20.01', 'Să schimb orion/meeting (#2)? Mesajul tău spune că e ceva nou.', 'Should this change orion/meeting (#2)? Your message says that it is new.'],
    ['#2 e în sala 4', 'update #3\nnote: Sala 4.', 'E vorba de laborator (#3)? Mesajul tău spune #2.', 'Is this about laborator (#3)? Your message names #2.'],
    ['ședința se mută', 'move #2\nwhen: tbd', 'Mai există atlas/meeting (#1). Te referi la orion/meeting (#2)?', 'There is also atlas/meeting (#1). Did you mean orion/meeting (#2)?'],
    ['se mută în sala 4', 'move #2\nwhere: Sala 4', 'E vorba de orion/meeting (#2)? Mesajul tău nu îi spune numele.', 'Is this about orion/meeting (#2)? Your message does not name it.'],
    ['ședința orion se mută pe 22 ianuarie', 'move #2\nwhen: 22.01'],
  ]) {
    assert.deepEqual(ask(text, source, 'ro'), romanian ? [romanian] : [], text);
    assert.deepEqual(ask(text, source, 'en'), english ? [english] : [], text);
    assert.deepEqual(ask(text, source), english ? [english] : [], text); // when no language is given
  }
});

test('isStatement: tells the fixed form from a sentence', () => {
  for (const text of ['cancel #12', 'retire atlas/meeting', 'add atlas/meeting\nwhen: fri', 'add Atlas/Report 2\n*text:* x', '\n  Update #3\nnote: x', 'add atlas/meeting', 'cancel Orion: meeting', 'Retire Fizică: examen', 'add Fizică: examen\nwhen: tbd']) assert.equal(isStatement(text), true, text);
  for (const text of ['cancel the atlas meeting', 'the atlas meeting moves', 'Update: the meeting moved', 'add a meeting for atlas on 14/12', 'Note: bring a laptop', 'ședința atlas e luni\ntext: x', 'cancel the meeting: Ana is ill', 'cancel meeting: Ana is ill', 'add homework: essay', 'cancel at 10:00']) assert.equal(isStatement(text), false, text);
  // A slip in it does not make a sentence of the form.
  for (const text of [
    'ad Atlas/invoice\nkind: deadline', 'add: Atlas/invoice\nwhen: fri', 'add:Atlas/invoice\nwhen: fri', 'Atlas/invoice\nwhen: fri', 'change #12\ntext: x', 'adaugă atlas/ședință\nwhen: 22.01', 'ad invoice\nwhen: fri',
    'udpate #3\nnote: x', 'cancell training\nnote: x', 'link: atlas\nto: orion', 'ad Team leaders/meeting\nwhen: fri', 'add: Team leaders/meeting\nwhen: fri', 'add Team leaders/meeting\nwen: 20.01', 'add Team leaders/ședință de lucru\nunde: Sala 2',
  ]) assert.equal(isStatement(text), true, text);
  // An invitation has lines like those of the form, and slashes stand in addresses and dates.
  for (const text of [
    'Atlas meeting\nWhen: Friday, 10:00\nWhere: Room 2', 'Atlas/Orion sync\nWhen: Friday\nWhere: Room 2', 'The Atlas/Orion meeting is moved:\nwhen: Friday', 'https://example.org/form\ntext: for expenses', 'example.org/form\nnote: new',
    'Movie night\nwhen: Friday', 'Updates meeting\nwhen: Friday', '14/01\ntext: no class', 'Update: the meeting moved\nwhen: Friday', 'and Atlas/Orion\nwhen: Friday', 'cancel the Atlas/Orion meeting\nReason: no room', 'atlas/invoice', 'ad Atlas/invoice', 'change #12',
  ]) assert.equal(isStatement(text), false, text);
  // A name of several words is one when it is saved.
  const { kb } = createStore();
  const editor = createEditor(kb, { isAdmin: () => true, today: () => today });
  const who = { by: 'ana', chatId: 'x' };
  for (const [saved, text] of [['add New office/move\nwhen: tbd', 'cancel New office/move'], ['add school trip\nwhen: tbd', 'retire school trip']]) {
    assert.equal(isStatement(text, kb), false, text);
    editor.propose(who, saved);
    editor.confirm(who);
    assert.equal(isStatement(text, kb), true, text);
  }
  assert.equal(isStatement('cancel the school trip', kb), false);
});

// The verbs and the fields stand once more in the patterns of draft.js. One that is missing there would send the form to
// the language model.
test('isStatement: knows every verb and every field of the form', () => {
  for (const verb of VERBS.keys()) assert.equal(isStatement(`${verb} atlas`), true, verb);
  // The name has two words and no slash, because under a name with a slash any line with a colon counts as a field.
  for (const field of new Set([...VERBS.values()].flatMap(({ takes }) => takes))) {
    assert.equal(isStatement(`add new office\n${field}: x`), true, field);
    assert.equal(isLikeStatement(`${field}: x`), true, field);
  }
});
