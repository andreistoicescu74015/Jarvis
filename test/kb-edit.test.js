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
  const { steps } = editor.propose(ANA, 'add mn/colocviu\nwhen: week 13-14\npoints: 10');
  assert.equal(steps.length, 1);
  assert.deepEqual(kb.heads(), []);
  assert.deepEqual(kb.nodes(), []);
  editor.confirm(ANA);
  const [entry] = kb.heads();
  assert.equal(entry.key, 'mn/colocviu');
  assert.equal(entry.kind, 'event');
  assert.equal(entry.by, 'ana');
  assert.deepEqual(kb.nodes().map((n) => n.label), ['MN', 'Colocviu MN']);
  assert.deepEqual(editor.confirm(ANA).problems, [{ code: 'nothing-pending' }]); // once
});

test('edit: a confirmation belongs to its author and chat, and expires', () => {
  const { kb, editor, clock } = setup();
  editor.propose(ANA, 'add mn/tema\nwhen: 19.11 23:59');
  assert.equal(editor.confirm(DAN).problems[0].code, 'nothing-pending');
  assert.equal(editor.confirm({ ...ANA, chatId: 'group' }).problems[0].code, 'nothing-pending');
  clock.now = 15 * 60_000 + 1;
  assert.equal(editor.confirm(ANA).problems[0].code, 'expired');
  assert.deepEqual(kb.heads(), []);
});

test('edit: drop forgets the proposal, and a new message replaces it even when it is wrong', () => {
  const { editor } = setup();
  editor.propose(ANA, 'add mn/tema\nwhen: 19.11');
  assert.equal(editor.drop(ANA), true);
  assert.equal(editor.drop(ANA), false);
  editor.propose(ANA, 'add mn/tema\nwhen: 19.11');
  editor.propose(ANA, 'add mn/tema');
  assert.equal(editor.confirm(ANA).problems[0].code, 'nothing-pending');
});

test('edit: the admin role is checked at the proposal, at the confirmation and at undo', () => {
  const { kb, editor, admins, save } = setup();
  assert.equal(editor.propose({ by: 'u', chatId: 'x' }, 'add mn/tema\nwhen: 19.11').problems[0].code, 'not-admin');
  save('add mn/tema\nwhen: 19.11');
  editor.propose(DAN, 'retire #1');
  admins.delete('dan');
  assert.equal(editor.confirm(DAN).problems[0].code, 'not-admin');
  assert.equal(editor.undo(DAN).problems[0].code, 'not-admin');
  assert.equal(kb.heads().length, 1);
});

test('edit: one wrong statement stops the whole message', () => {
  const { kb, editor, codes } = setup();
  assert.deepEqual(codes('add mn/tema\nwhen: 19.11\n\nadd mn/test\nwhen: 31.11'), ['bad-date']);
  assert.deepEqual(codes('add mn/tema\nwhen: 19.11\n\ncancel tais/test'), ['no-entry']);
  assert.equal(editor.confirm(ANA).problems[0].code, 'nothing-pending');
  assert.deepEqual(kb.heads(), []);
});

test('edit: update keeps the other fields, move changes the time, cancel keeps it visible, retire hides it', () => {
  const { kb, save } = setup();
  save('add tais/test-3\nwhen: week 11-12\npoints: 10\nwhere: A02');
  save('update tais/test-3\npoints: 15');
  save('move #1\nwas: week 11-12\nwhen: week 13-14');
  let head = kb.head(1);
  assert.deepEqual([head.points, head.where, head.when[0].weekFrom, head.change], [15, 'A02', 13, 'move']);
  save('cancel #1\nnote: Se echivaleaza.');
  head = kb.head(1);
  assert.deepEqual([head.status, head.note, head.points], ['cancelled', 'Se echivaleaza.', 15]);
  save('update #1\nwhen: week 14'); // a new date puts it back
  assert.equal(kb.head(1).status, 'active');
  save('retire #1');
  assert.deepEqual(kb.heads(), []);
  assert.equal(kb.history(1).length, 6);
});

test('edit: the guard refuses a change based on an old value', () => {
  const { codes, save } = setup();
  save('add mn/pregatire\nwhen: 17.11 12:00-14:00\nwhen: 17.11 14:00-16:00\nwhere: ED205');
  assert.deepEqual(codes('move mn/pregatire\nwas: 18.11 12:00\nwhen: 19.11 12:00'), ['was-mismatch']);
  assert.deepEqual(codes('move mn/pregatire\nwas: AN030\nwhere: AN031'), ['was-mismatch']);
  assert.deepEqual(codes('move mn/pregatire\nwas: 17.11 14:00-16:00\nwhen: 19.11 12:00'), []); // one of its times
  assert.deepEqual(codes('move mn/pregatire\nwas: ed205\nwhere: AN031'), []);
});

test('edit: a target has to mean exactly one entry', () => {
  const { codes, save } = setup();
  save('add mn/tema\nkind: deadline\nwhen: 19.11\n\nadd mn/tema\nkind: rule\ntext: Se prezinta.');
  assert.deepEqual(codes('cancel mn/tema'), ['ambiguous-entry']);
  assert.deepEqual(codes('cancel mn/test'), ['no-entry']);
  assert.deepEqual(codes('cancel #9'), ['unknown-entry']);
  assert.deepEqual(codes('cancel #1\n\nfix #1\npoints: 3'), ['entry-twice']);
  save('retire #1');
  assert.deepEqual(codes('update #1\npoints: 3'), ['unknown-entry']);
  assert.deepEqual(codes('update mn/tema\npoints: 3'), []); // one is left
});

test('edit: an alias works as a target, belongs to one subject, and can follow the subject in one message', () => {
  const { kb, codes, save } = setup();
  save('add mn/tema\nwhen: 19.11\n\nalias mn\nto: metode numerice, Metode');
  save('update metode numerice/tema\npoints: 5');
  assert.equal(kb.head(1).points, 5);
  save('add metode/curs\nwhere: AN030\ntext: Cursul se tine fizic.');
  assert.equal(kb.heads()[1].key, 'mn/curs');
  save('add tais/curs\nwhen: every fri 16:00');
  assert.deepEqual(codes('alias tais\nto: metode'), ['alias-taken']);
  assert.deepEqual(codes('alias tais\nto: mn'), ['alias-taken']); // the key of another subject
  assert.deepEqual(codes('alias tais\nto: semnale\n\nalias mn\nto: semnale'), ['alias-taken']);
  assert.deepEqual(codes('alias xx\nto: yy'), ['unknown-node']);
  assert.deepEqual(codes('link mn\nto: xx'), ['unknown-node']);
});

test('edit: link connects two subjects', () => {
  const { kb, save } = setup();
  save('add mn/curs\nwhen: every thu 10:00\n\nadd drive\nurl: https://example.org/d\n\nlink mn\nto: drive');
  assert.ok(kb.neighbours(['mn'], 1).some((n) => n.key === 'drive'));
});

test('edit: what changed between the preview and the confirmation is not overwritten', () => {
  const { kb, editor, save } = setup();
  save('add mn/tema\nwhen: 19.11');
  editor.propose(ANA, 'update mn/tema\npoints: 5');
  save('update mn/tema\npoints: 7', DAN);
  assert.deepEqual(editor.confirm(ANA).problems, [{ code: 'changed-meanwhile' }]);
  assert.equal(kb.head(1).points, 7);
  // The same for a name another admin gave away meanwhile: no half-written message.
  editor.propose(ANA, 'alias mn\nto: metode');
  save('add tais/curs\nwhen: every fri\n\nalias tais\nto: metode', DAN);
  assert.equal(editor.confirm(ANA).problems[0].code, 'changed-meanwhile');
});

test('edit: undo takes back the last saved message', () => {
  const { kb, editor, save } = setup();
  assert.equal(editor.undo(ANA).problems[0].code, 'nothing-to-undo');
  save('add mn/tema\nwhen: 19.11');
  save('move mn/tema\nwhen: 26.11');
  assert.match(editor.undo(DAN).undone.source, /^move mn\/tema/);
  assert.equal(kb.head(1).when[0].date, '2026-11-19');
  editor.undo(DAN);
  assert.deepEqual(kb.heads(), []);
});

test('present: the preview shows old and new values, new subjects and possible duplicates', () => {
  const { kb, editor, save } = setup();
  const cal = { weeks: [{ n: 13, monday: '2027-01-11' }, { n: 14, monday: '2027-01-18' }], today: TODAY };
  const preview = (text) => toPlain(previewText(editor.propose(ANA, text).steps, cal, labeller(kb)));
  const first = preview('add tais/test-3\nwhen: week 13-14 (321)\ncertainty: tentative');
  assert.match(first, /1\. Adaug la Test 3 TAIS \(tais\/test-3\)/);
  assert.match(first, /când: săptămânile 13-14 \(11-24 ianuarie 2027\) \(grupa 321\)/);
  assert.match(first, /siguranță: neconfirmat/);
  assert.match(first, /subiect nou: tais, tais\/test-3/);
  editor.confirm(ANA);
  assert.match(preview('add tais/test-3\nwhen: 20.11'), /există deja #1 \(eveniment\)/);
  assert.match(preview('move #1\nwhen: 27.11 14:00'), /când: vineri, 27 noiembrie, ora 14:00 \(era: săptămânile 13-14/);
  assert.match(preview('fix #1\ncertainty: tentative'), /nu se schimbă nimic/);
  save('retire #1');
});

test('present: every problem the parser and the planner can report has a text', () => {
  const { editor, save } = setup();
  const cal = { weeks: [], today: TODAY };
  save('add mn/tema\nkind: deadline\nwhen: 19.11\n\nadd mn/tema\nkind: rule\ntext: x\n\nadd tais/curs\nwhere: A02\ntext: y\n\nalias mn\nto: metode');
  const wrong = [
    'foo mn', '  x\nadd mn/a\n  y\ntext: z', 'add #1\ntext: x', 'add mn/a\nloc: x\ntext: y', 'add mn/a\nto: x\ntext: y', 'add mn/a\nkind: rule\nkind: rule\ntext: y',
    'add mn/a', 'add mn/a\ntext:', 'add mn/a\ntext: x\nkind: y', 'add mn/a\ntext: x\npoints: y', 'add mn/a\nurl: y', 'alias mn\nto: a,,b', 'add mn/a\ntext: x\nfor: A',
    'add mn/a\nwhen: maine', 'add mn/a\nwhen: 31.11', 'add mn/a\nwhen: joi 20.11', 'add mn/a\nwhen: 20.11 14', 'add mn/a\nwhen: 20.11 16:00-14:00', 'add mn/a\nwhen: week 0',
    'alias xx\nto: y', 'alias tais\nto: metode', 'update #99\npoints: 1', 'cancel tais/test', 'cancel mn/tema', 'cancel #1\n\nretire #1',
    'move #1\nwas: 20.11\nwhen: 21.11', 'move #3\nwas: B1\nwhere: B2', 'move #2\nwas: 20.11\nwhen: 21.11', '',
  ];
  const seen = new Set();
  for (const text of wrong) {
    const { problems } = editor.propose(ANA, text);
    assert.ok(problems?.length, `accepted: ${text}`);
    for (const p of problems) seen.add(p.code);
    const shown = toPlain(problemsText(problems, cal));
    assert.doesNotMatch(shown, /undefined|\[object/, text);
  }
  assert.equal(seen.size, 27, [...seen].join(' '));
  for (const code of ['not-admin', 'expired', 'nothing-pending', 'changed-meanwhile', 'nothing-to-undo']) {
    assert.match(toPlain(problemsText([{ code }], cal)), /^\p{Lu}.+\.$/u);
  }
  const many = Array.from({ length: 10 }, (_, n) => ({ code: 'bad-week', line: n + 1 }));
  assert.match(toPlain(problemsText(many, cal)), /și încă 2/);
});
