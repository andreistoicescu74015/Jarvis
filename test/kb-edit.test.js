import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createEditor } from '../src/kb/edit.js';
import { labeller, previewText, problemsText } from '../src/kb/present.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-11-10';
const ANA = { by: 'ana', chatId: 'dm-ana' };
const DAN = { by: 'dan', chatId: 'dm-dan' };

function setup() {
  const { kb } = createStore();
  const clock = { now: 0 };
  const admins = new Set(['ana', 'dan']);
  const editor = createEditor(kb, { isAdmin: (id) => admins.has(id), today: () => TODAY, now: () => clock.now });
  /** Propose and confirm; the statement has to be valid. */
  const save = (text, who = ANA) => {
    const { problems } = editor.propose(who, text);
    assert.equal(problems, undefined, JSON.stringify(problems));
    assert.equal(editor.confirm(who).problems, undefined);
  };
  const codes = (text, who = ANA) => (editor.propose(who, text).problems ?? []).map((p) => p.code);
  return { kb, editor, clock, admins, save, codes };
}

test('edit: nothing is written before the confirmation, and the confirmation writes what was shown', () => {
  const { kb, editor } = setup();
  const { steps } = editor.propose(ANA, 'add atlas/review\nwhen: week 13-14\npoints: 10');
  assert.equal(steps.length, 1);
  assert.deepEqual(kb.heads(), []);
  assert.deepEqual(kb.nodes(), []);
  editor.confirm(ANA);
  const [entry] = kb.heads();
  assert.equal(entry.key, 'atlas/review');
  assert.equal(entry.kind, 'event');
  assert.equal(entry.by, 'ana');
  assert.deepEqual(kb.nodes().map((n) => n.label), ['Atlas', 'Atlas: review']);
  assert.deepEqual(editor.confirm(ANA).problems, [{ code: 'nothing-pending' }]); // once
});

test('edit: a confirmation belongs to its author and chat, and expires', () => {
  const { kb, editor, clock } = setup();
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11 23:59');
  assert.equal(editor.confirm(DAN).problems[0].code, 'nothing-pending');
  assert.equal(editor.confirm({ ...ANA, chatId: 'group' }).problems[0].code, 'nothing-pending');
  clock.now = 15 * 60_000 + 1;
  assert.equal(editor.confirm(ANA).problems[0].code, 'expired');
  assert.deepEqual(kb.heads(), []);
});

test('edit: drop forgets the proposal, and a new message replaces it even when it is wrong', () => {
  const { editor, clock } = setup();
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11');
  assert.equal(editor.drop(ANA), true);
  assert.equal(editor.drop(ANA), false);
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11');
  editor.propose(ANA, 'add atlas/invoice');
  assert.equal(editor.confirm(ANA).problems[0].code, 'nothing-pending');
  // The preview says that something was dropped, but not after the same message again or one that had expired.
  const replaces = (day) => editor.propose(ANA, `add atlas/invoice\nwhen: ${day}`).replaces;
  assert.deepEqual([replaces('19.11'), replaces('19.11'), replaces('20.11')], [false, false, true]);
  clock.now = 15 * 60_000 + 1;
  assert.equal(replaces('21.11'), false);
});

test('edit: the admin role is checked at the proposal, at the confirmation and at undo', () => {
  const { kb, editor, admins, save } = setup();
  assert.equal(editor.propose({ by: 'u', chatId: 'x' }, 'add atlas/invoice\nwhen: 19.11').problems[0].code, 'not-admin');
  save('add atlas/invoice\nwhen: 19.11');
  editor.propose(DAN, 'retire #1');
  admins.delete('dan');
  assert.equal(editor.confirm(DAN).problems[0].code, 'not-admin');
  assert.equal(editor.undo(DAN).problems[0].code, 'not-admin');
  assert.equal(kb.heads().length, 1);
});

test('edit: one wrong statement stops the whole message', () => {
  const { kb, editor, codes } = setup();
  assert.deepEqual(codes('add atlas/invoice\nwhen: 19.11\n\nadd atlas/test\nwhen: 31.11'), ['bad-date']);
  assert.deepEqual(codes('add atlas/invoice\nwhen: 19.11\n\ncancel orion/test'), ['no-entry']);
  assert.equal(editor.confirm(ANA).problems[0].code, 'nothing-pending');
  assert.deepEqual(kb.heads(), []);
});

test('edit: update keeps the other fields, move changes the time, cancel keeps it visible, retire hides it', () => {
  const { kb, save } = setup();
  save('add orion/report-3\nwhen: week 11-12\npoints: 10\nwhere: B12');
  save('update orion/report-3\npoints: 15');
  save('move #1\nwas: week 11-12\nwhen: week 13-14');
  let head = kb.head(1);
  assert.deepEqual([head.points, head.where, head.when[0].weekFrom, head.change], [15, 'B12', 13, 'move']);
  save('cancel #1\nnote: Moved to spring.');
  head = kb.head(1);
  assert.deepEqual([head.status, head.note, head.points], ['cancelled', 'Moved to spring.', 15]);
  save('update #1\nwhen: week 14'); // a new date puts it back
  assert.equal(kb.head(1).status, 'active');
  save('retire #1');
  assert.deepEqual(kb.heads(), []);
  assert.equal(kb.history(1).length, 6);
});

test('edit: a subject is called the way it was first written, also behind an alias', () => {
  const { kb, save } = setup();
  save('add Resurse Umane/Întâlnire  lunară\ntext: x\n\nadd resurse-umane/plăți\ntext: y');
  assert.deepEqual(kb.nodes().map((n) => [n.key, n.label]), [
    ['resurse-umane', 'Resurse Umane'],
    ['resurse-umane/intalnire-lunara', 'Resurse Umane: Întâlnire lunară'],
    ['resurse-umane/plati', 'Resurse Umane: plăți'],
  ]);
  save('alias resurse-umane\nto: HR Team');
  save('add HR Team/Politica nouă\ntext: z'); // the subject keeps its name
  assert.equal(kb.node('resurse-umane/politica-noua').label, 'Resurse Umane: Politica nouă');
});

test('edit: a cancelled entry stays cancelled until it gets a new time, and the preview says which', () => {
  const { kb, editor, save } = setup();
  const cal = { weeks: [], breaks: [], today: TODAY };
  const preview = (text) => toPlain(previewText(editor.propose(ANA, text), cal, labeller(kb)));
  save('add atlas/meeting\nwhen: 19.11 10:00\nwhere: Room 2');
  save('cancel #1\nnote: The room is closed.');
  for (const text of ['fix #1\nnote: The room is closed for repairs.', 'update #1\nwhere: Room 4', 'move #1\nwhere: Room 5']) {
    assert.match(preview(text), /\n {3}it stays cancelled\n/, text);
    editor.confirm(ANA);
    assert.deepEqual([kb.head(1).status, kb.head(1).note], ['cancelled', 'The room is closed for repairs.'], text);
  }
  assert.match(preview('move #1\nwhen: 20.11 10:00'), /\n {3}no longer cancelled\n/);
  editor.confirm(ANA);
  assert.deepEqual([kb.head(1).status, kb.head(1).note], ['active', undefined]); // the note said why it was cancelled
  save('update #1\nnote: Bring a laptop.');
  save('move #1\nwhen: 21.11 10:00');
  assert.equal(kb.head(1).note, 'Bring a laptop.');
});

test('edit: a last day that would hide the change goes away, and the preview says so', () => {
  const cal = { weeks: [{ n: 1, monday: '2026-11-30' }], breaks: [], today: TODAY };
  const trip = 'when: 15.11\nuntil: 20.11';
  const lift = 'text: Out of order.\nuntil: 09.11'; // yesterday
  for (const [entry, change, until] of [
    [trip, 'move #1\nwhen: 05.12'],
    [trip, 'move #1\nwhen: 18.11 - 22.11'],
    [trip, 'move #1\nwhen: week 1'],
    [trip, 'move #1\nwhen: tbd'], // it can be after that day
    [trip, 'move #1\nwhen: week 20'], // and this one too, because it has no dates yet
    [trip, 'move #1\nwhen: 20.11', '2026-11-20'],
    [trip, 'move #1\nwhen: every fri', '2026-11-20'], // a course that ends on the same day
    [trip, 'update #1\ntext: Bring food.', '2026-11-20'],
    [trip, 'update #1\nwhen: 05.12\nuntil: 22.11', '2026-11-22'], // what the admin wrote
    ['when: tbd\nuntil: 20.11', 'update #1\nwhen: tbd\ntext: Bring food.', '2026-11-20'],
    [lift, 'update #1\ntext: It works.'],
    [lift, 'fix #1\npoints: 1'],
    [lift, 'move #1\nwhere: B1'],
    [lift, 'update #1\ntext: It works.\nuntil: 08.11', '2026-11-08'],
    [lift, 'cancel #1', '2026-11-09'],
    [lift, 'retire #1', '2026-11-09'],
    [lift.replace('09', '10'), 'update #1\ntext: It works.', '2026-11-10'], // shown today
  ]) {
    const { kb, editor, save } = setup();
    editor.proposeCalendar(ANA, { weeks: cal.weeks, breaks: [] }, 'weeks');
    editor.confirm(ANA);
    save(`add trip\n${entry}`);
    const preview = toPlain(previewText(editor.propose(ANA, change), cal, labeller(kb)));
    editor.confirm(ANA);
    assert.equal(kb.head(1).until, until, `${entry}\n${change}`);
    assert.equal(/\n {3}until: removed \(was: \d+ November 2026\)/.test(preview), !until, preview);
  }
});

test('edit: a dash takes a field away in a change, and only there', () => {
  const { kb, codes, save } = setup();
  save('add atlas/invoice\nwhen: 19.11\nwhere: B1\nfor: 101\nuntil: 20.11\npoints: 5\ntext: x\nnote: y\nurl: https://example.org');
  save('update #1\nwhere: -\nfor: -\nuntil: -\npoints: -\ntext: -\nnote: -\nurl: -');
  const { where, groups, until, points, text, note, urls, when } = kb.head(1);
  assert.deepEqual([where, groups, until, points, text, note, urls], Array(7).fill(undefined));
  assert.equal(when.length, 1);
  assert.deepEqual(codes('move #1\nwhere: -'), []); // the same words, so a place too
  assert.deepEqual(codes('add atlas/x\ntext: a\nuntil: -'), ['bad-date']);
  save('add atlas/rule\ntext: only this');
  assert.deepEqual(codes('fix #2\ntext: -'), ['nothing-left']);
});

test('edit: small traps of writing on a phone', () => {
  const { kb, editor, codes, save } = setup();
  assert.deepEqual(editor.propose(ANA, 'add atlas/review when: 22.12 14:00 where: Room 3').problems, [{ line: 1, code: 'one-line', value: 'add atlas/review' }]);
  save('add atlas/info\ntext: before\u0000after\u0007 the end');
  assert.equal(kb.head(1).text, 'beforeafter the end');
  save('alias atlas\nto: base\n\nadd base/rules\ntext: x'); // an alias counts at once
  assert.equal(kb.head(2).key, 'atlas/rules');
  save('add atlas/training\nwhen: 17.11 12:00 (101, 103)');
  assert.deepEqual(codes('move #3\nwas: 17.11 12:00\nwhen: 18.11 12:00'), []); // the groups need not be repeated
  assert.deepEqual(codes('move #3\nwas: 17.11 12:00 (102)\nwhen: 18.11 12:00'), ['was-mismatch']);
  save('add room\ntext: The big room is upstairs.\n\nadd group\ntext: Groups have numbers.'); // ordinary words
  assert.equal(kb.heads().length, 5);
});

test('present: the preview shows every field that will be saved, the year of every date, and what is past', () => {
  const { kb, editor } = setup();
  const cal = { weeks: [], breaks: [], today: TODAY };
  const shown = toPlain(previewText(editor.propose(ANA, 'add atlas/x\nkind: rule\nwhen: 01.10 14:00\nwhere: B1\nfor: 101\ncertainty: tentative\nuntil: 20.11\npoints: 5\ntext: t\nnote: n\nurl: L = https://example.org/x'), cal, labeller(kb)));
  for (const line of ['kind: rule', 'when: Thursday, 1 October 2026, 14:00 (past)', 'where: B1', 'for: 101', 'certainty: tentative', 'until: 20 November 2026', 'points: 5', 'text: t', 'note: n', 'url: L: https://example.org/x']) {
    assert.ok(shown.includes(`\n   ${line}\n`), line);
  }
  assert.doesNotMatch(toPlain(previewText(editor.propose(ANA, 'add atlas/y\nwhen: 01.10 - 30.11'), cal, labeller(kb))), /past/); // it has begun
});

test('edit: the guard refuses a change based on an old value', () => {
  const { codes, save } = setup();
  save('add atlas/training\nwhen: 17.11 12:00-14:00\nwhen: 17.11 14:00-16:00\nwhere: B25');
  assert.deepEqual(codes('move atlas/training\nwas: 18.11 12:00\nwhen: 19.11 12:00'), ['was-mismatch']);
  assert.deepEqual(codes('move atlas/training\nwas: B30\nwhere: B31'), ['was-mismatch']);
  assert.deepEqual(codes('move atlas/training\nwas: 17.11 14:00-16:00\nwhen: 19.11 12:00'), []); // one of its times
  assert.deepEqual(codes('move atlas/training\nwas: b25\nwhere: B31'), []);
  save('add atlas/exam\nwhen: 19.11\nwhere: Room 204, wing C');
  for (const place of ['Room 2', 'Room 20', 'win', 'Room C']) assert.deepEqual(codes(`move atlas/exam\nwas: ${place}\nwhere: B31`), ['was-mismatch'], place);
  for (const place of ['204', 'wing c', 'Room 204 wing C']) assert.deepEqual(codes(`move atlas/exam\nwas: ${place}\nwhere: B31`), [], place);
});

test('edit: a target has to mean exactly one entry', () => {
  const { codes, save } = setup();
  save('add atlas/invoice\nkind: deadline\nwhen: 19.11\n\nadd atlas/invoice\nkind: rule\ntext: Signed copies only.');
  assert.deepEqual(codes('cancel atlas/invoice'), ['ambiguous-entry']);
  assert.deepEqual(codes('cancel atlas/test'), ['no-entry']);
  assert.deepEqual(codes('cancel #9'), ['unknown-entry']);
  assert.deepEqual(codes('cancel #1\n\nfix #1\npoints: 3'), ['entry-twice']);
  save('retire #1');
  assert.deepEqual(codes('update #1\npoints: 3'), ['unknown-entry']);
  assert.deepEqual(codes('update atlas/invoice\npoints: 3'), []); // one is left
});

test('edit: an alias works as a target, belongs to one subject, and can follow the subject in one message', () => {
  const { kb, codes, save } = setup();
  save('add atlas/invoice\nwhen: 19.11\n\nalias atlas\nto: new office, Office');
  save('update new office/invoice\npoints: 5');
  assert.equal(kb.head(1).points, 5);
  save('add office/meeting\nwhere: B30\ntext: On site.');
  assert.equal(kb.heads()[1].key, 'atlas/meeting');
  save('add orion/meeting\nwhen: every fri 16:00');
  assert.deepEqual(codes('alias orion\nto: office'), ['alias-taken']);
  assert.deepEqual(codes('alias orion\nto: atlas'), ['alias-taken']); // the key of another subject
  assert.deepEqual(codes('alias orion\nto: semnale\n\nalias atlas\nto: semnale'), ['alias-taken']);
  assert.deepEqual(codes('alias xx\nto: yy'), ['unknown-node']);
  assert.deepEqual(codes('link atlas\nto: xx'), ['unknown-node']);
});

test('edit: link connects two subjects', () => {
  const { kb, save } = setup();
  save('add atlas/meeting\nwhen: every thu 10:00\n\nadd drive\nurl: https://example.org/d\n\nlink atlas\nto: drive');
  assert.ok(kb.neighbours(['atlas'], 1).some((n) => n.key === 'drive'));
});

test('edit: what changed between the preview and the confirmation is not overwritten', () => {
  const { kb, editor, save } = setup();
  save('add atlas/invoice\nwhen: 19.11');
  editor.propose(ANA, 'update atlas/invoice\npoints: 5');
  save('update atlas/invoice\npoints: 7', DAN);
  assert.deepEqual(editor.confirm(ANA).problems, [{ code: 'changed-meanwhile' }]);
  assert.equal(kb.head(1).points, 7);
  // The same for a name another admin gave away meanwhile: no half-written message.
  editor.propose(ANA, 'alias atlas\nto: office');
  save('add orion/meeting\nwhen: every fri\n\nalias orion\nto: office', DAN);
  assert.equal(editor.confirm(ANA).problems[0].code, 'changed-meanwhile');
});

test('edit: undo takes back the last saved message', () => {
  const { kb, editor, save } = setup();
  assert.equal(editor.undo(ANA).problems[0].code, 'nothing-to-undo');
  save('add atlas/invoice\nwhen: 19.11');
  save('move atlas/invoice\nwhen: 26.11');
  assert.match(editor.undo(DAN).undone.source, /^move atlas\/invoice/);
  assert.equal(kb.head(1).when[0].date, '2026-11-19');
  editor.undo(DAN);
  assert.deepEqual(kb.heads(), []);
});

test('present: the preview shows old and new values, new subjects and possible duplicates', () => {
  const { kb, editor, save } = setup();
  const cal = { weeks: [{ n: 13, monday: '2027-01-11' }, { n: 14, monday: '2027-01-18' }], breaks: [], today: TODAY };
  const preview = (text) => toPlain(previewText(editor.propose(ANA, text), cal, labeller(kb)));
  const first = preview('add orion/report-3\nwhen: week 13-14 (101)\ncertainty: tentative');
  assert.match(first, /1\. Add to Orion: report 3 \(orion\/report-3\)/);
  assert.match(first, /when: weeks 13-14 \(11-24 January 2027\) \(group 101\)/);
  assert.match(first, /certainty: tentative/);
  assert.match(first, /new: orion, orion\/report-3/);
  editor.confirm(ANA);
  assert.match(preview('add orion/report-3\nwhen: 20.11'), /#1 \(event\) is already there/);
  assert.match(preview('move #1\nwhen: 27.11 14:00'), /when: Friday, 27 November 2026, 14:00 \(was: weeks 13-14/);
  assert.match(preview('fix #1\ncertainty: tentative'), /nothing changes/);
  save('retire #1');
});

test('present: every problem the parser and the planner can report has a text', () => {
  const { editor, save } = setup();
  const cal = { weeks: [], today: TODAY };
  save('add atlas/invoice\nkind: deadline\nwhen: 19.11\n\nadd atlas/invoice\nkind: rule\ntext: x\n\nadd orion/meeting\nwhere: B12\ntext: y\n\nalias atlas\nto: office');
  const wrong = [
    'foo atlas', '  x\nadd atlas/a\n  y\ntext: z', 'add #1\ntext: x', 'add atlas/a\nloc: x\ntext: y', 'add atlas/a\nto: x\ntext: y', 'add atlas/a\nkind: rule\nkind: rule\ntext: y',
    'add atlas/a', 'add atlas/a\ntext:', 'add atlas/a\ntext: x\nkind: y', 'add atlas/a\ntext: x\npoints: y', 'add atlas/a\nurl: y', 'alias atlas\nto: a,,b', 'add atlas/a\ntext: x\nfor: A',
    'add atlas/a\nwhen: maine', 'add atlas/a\nwhen: 31.11', 'add atlas/a\nwhen: joi 20.11', 'add atlas/a\nwhen: 20.11 14', 'add atlas/a\nwhen: 20.11 16:00-14:00', 'add atlas/a\nwhen: week 0',
    'alias xx\nto: y', 'alias orion\nto: office', 'update #99\npoints: 1', 'cancel orion/test', 'cancel atlas/invoice', 'cancel #1\n\nretire #1',
    'add atlas/a text: x', 'update #3\ntext: -', 'move #1\nwas: 20.11\nwhen: 21.11', 'move #3\nwas: C1\nwhere: C2', 'move #2\nwas: 20.11\nwhen: 21.11', '',
  ];
  const seen = new Set();
  for (const text of wrong) {
    const { problems } = editor.propose(ANA, text);
    assert.ok(problems?.length, `accepted: ${text}`);
    for (const p of problems) seen.add(p.code);
    const shown = toPlain(problemsText(problems, cal));
    assert.doesNotMatch(shown, /undefined|\[object/, text);
  }
  assert.equal(seen.size, 29, [...seen].join(' '));
  for (const code of ['not-admin', 'expired', 'nothing-pending', 'changed-meanwhile', 'nothing-to-undo']) {
    assert.match(toPlain(problemsText([{ code }], cal)), /^\p{Lu}.+\.$/u);
  }
  const said = (text) => toPlain(problemsText(editor.propose(ANA, text).problems, cal)).split('\n').at(-1);
  for (const day of ['22.01 14:00', 'friday', '31.02']) assert.equal(said(`add atlas/a\ntext: x\nuntil: ${day}`), `- line 3: I do not understand the day "${day}"; write only a date, such as until: 22.01.`);
  const many = Array.from({ length: 10 }, (_, n) => ({ code: 'bad-week', line: n + 1 }));
  assert.match(toPlain(problemsText(many, cal)), /and 2 more/);
});
