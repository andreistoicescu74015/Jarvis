import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createEditor } from '../src/kb/edit.js';
import { labeller, previewText } from '../src/kb/present.js';
import { problemsText } from '../src/kb/problems.js';
import { toPlain, toWhatsApp } from '../src/core/format.js';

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

test('edit: drop forgets the proposal and gives it back, and a new message replaces it even when it is wrong', () => {
  const { editor, clock } = setup();
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11', { isDrafted: true });
  const { source, isDrafted } = editor.drop(ANA);
  assert.deepEqual([source, isDrafted], ['add atlas/invoice\nwhen: 19.11', true]);
  assert.equal(editor.drop(ANA), undefined);
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11');
  editor.propose(ANA, 'add atlas/invoice');
  assert.equal(editor.confirm(ANA).problems[0].code, 'nothing-pending');
  // The preview says that something was dropped, but not after the same message again or one that had expired.
  const replaces = (day) => editor.propose(ANA, `add atlas/invoice\nwhen: ${day}`).replaces;
  assert.deepEqual([replaces('19.11'), replaces('19.11'), replaces('20.11')], [false, false, true]);
  clock.now = 15 * 60_000 + 1;
  assert.equal(replaces('21.11'), false);
});

test('edit: a change waits for its author only, until it is confirmed, dropped or 15 minutes old', () => {
  const { editor, clock } = setup();
  const waits = () => [ANA, DAN].map((who) => !!editor.waiting(who));
  assert.deepEqual(waits(), [false, false]);
  editor.propose(ANA, 'add atlas/invoice\nwhen: 19.11');
  assert.deepEqual(waits(), [true, false]);
  editor.confirm(ANA);
  assert.deepEqual(waits(), [false, false]);
  editor.propose(ANA, 'fix #1\nwhen: 20.11');
  clock.now = 15 * 60_000 + 1;
  assert.deepEqual(waits(), [false, false]);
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
    assert.match(preview(text), /\nIt stays marked as cancelled\.\n/, text);
    editor.confirm(ANA);
    assert.deepEqual([kb.head(1).status, kb.head(1).note], ['cancelled', 'The room is closed for repairs.'], text);
  }
  assert.match(preview('move #1\nwhen: 20.11 10:00'), /\nIt is no longer marked as cancelled\.\n/);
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
    assert.equal(/\nShown until: removed \(was: \d+ November 2026\)/.test(preview), !until, preview);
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
  assert.deepEqual(shown.split('\n').slice(1, 11), ['When: Thursday, 1 October 2026, 14:00 (past)', 'Where: B1', 'For: group 101', 'Kind: rule', 'State: not confirmed', 'Shown until: 20 November 2026', 'Points: 5', 'Text: t', 'Note: n', 'Link: L: https://example.org/x']);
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
  assert.ok(first.startsWith('New: Orion: report 3\nWhen: weeks 13-14 (11-24 January 2027) (group 101)\nState: not confirmed\nOrion is a new name: nothing else is saved under it.\n\n'), first);
  editor.confirm(ANA);
  assert.match(preview('add orion/report-3\nwhen: 20.11'), /\nThere is already Orion: report 3 \(#1\): weeks 13-14 [^\n]+\. This would be one more\. /);
  assert.match(preview('move #1\nwhen: 27.11 14:00'), /\nWhen: Friday, 27 November 2026, 14:00 \(was: weeks 13-14/);
  assert.match(preview('fix #1\ncertainty: tentative'), /^Correction: Orion: report 3 \(#1\)\nNothing changes\.\n/);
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
    'add atlas/a text: x', 'update #3\ntext: -', 'move #1\nwas: 20.11\nwhen: 21.11', 'move #3\nwas: C1\nwhere: C2', 'move #2\nwas: 20.11\nwhen: 21.11', '', 'add atlas/a\nwhen 20.11',
    // the same problems in other places
    'add', 'link #1\nto: a', 'add a/b/c/d\ntext: x', 'when: 20.11', 'add atlas/a\n\nwhen: 20.11', 'add atlas/a\n  when: 20.11', 'retire #1\nnote: x', 'link atlas\nurl: https://example.org', 'link atlas', 'link atlas\nto: #3', 'link atlas\nto: https://example.org',
    'move #1\nto', 'cancel #1\nloc: x', 'alias atlas\nname: x', 'add atlas/a\ntext: x\nadd sugar', 'add atlas/a\ntext: x\nuntil: 31.02', 'add atlas/a\nuntil: 20.11', 'add atlas/a\ndata: 20.11\nora: 10', 'add atlas/a\nora: 10:00', 'add atlas/a\ntermen: x', 'update #1\nnote:', 'update #1\nwhen: -', 'cancel 1',
  ];
  const seen = new Set();
  for (const text of wrong) {
    const { problems } = editor.propose(ANA, text);
    assert.ok(problems?.length, `accepted: ${text}`);
    for (const p of problems) seen.add(p.code);
    for (const source of [text, undefined]) {
      const [english, romanian] = ['en', 'ro'].map((lang) => toPlain(problemsText(problems, { ...cal, lang }, source)));
      for (const shown of [english, romanian]) assert.doesNotMatch(shown, /undefined|\[object|NaN|[\u2010-\u2015\u2018-\u201f\u2026\u2190-\u21ff~]/, text);
      assert.match(english, /^(?:Nothing was saved:\n- |There is no change in that message\. )/);
      assert.match(romanian, /^(?:Nu am salvat nimic:\n- |Nu e nicio schimbare în mesajul acela\. )/);
      assert.equal(toPlain(problemsText(problems, cal, source)), english); // when no language is given
    }
  }
  assert.equal(seen.size, 30, [...seen].join(' '));
  const many = Array.from({ length: 10 }, (_, n) => ({ code: 'bad-week', line: n + 1 }));
  assert.match(toPlain(problemsText(many, cal)), /and 2 more$/);
  assert.match(toPlain(problemsText(many, { ...cal, lang: 'ro' })), /și încă 2$/);
});

test('present: what cannot be saved or confirmed as a whole is said in a sentence', () => {
  const said = (code, lang) => toPlain(problemsText([{ code }], { weeks: [], today: TODAY, lang }));
  for (const [code, english, romanian] of [
    ['expired', 'The 15 minutes have passed, so nothing was saved. Send the change again.', 'Au trecut cele 15 minute, așa că nu am salvat nimic. Trimite schimbarea din nou.'],
    ['nothing-pending', 'You have nothing to confirm here. A change waits for 15 minutes, only in the chat where you sent it, and only until you send another one or I restart.', 'Nu ai nimic de confirmat aici. O schimbare așteaptă 15 minute, doar în chatul în care ai trimis-o și doar până trimiți alta sau până repornesc.'],
    ['changed-meanwhile', 'Nothing was saved, because the same thing was changed meanwhile. Send your change again to see what it does now.', 'Nu am salvat nimic, pentru că între timp s-a schimbat același lucru. Trimite schimbarea din nou ca să vezi ce face acum.'],
    ['nothing-to-undo', 'There is nothing to take back.', 'Nu e nimic de retras.'],
    ['not-admin', 'Only my admins can change what is saved.', 'Doar adminii mei pot schimba ce e salvat.'],
    ['empty', 'There is no change in that message. jarvis help save shows how to write one.', 'Nu e nicio schimbare în mesajul acela. jarvis ajutor save arată cum se scrie una.'],
  ]) {
    assert.equal(said(code, 'en'), english);
    assert.equal(said(code, 'ro'), romanian);
  }
});

test('present: a problem begins with the line as it was typed and says what to write instead', () => {
  const { editor, save } = setup();
  save('add atlas/invoice\nkind: deadline\nwhen: 19.11 17:00\nfor: 101, 102\n\nadd atlas/invoice\nkind: rule\ntext: Send it to the office on the second floor.\nBefore noon.\n\nadd atlas/invoice\nurl: https://example.org/form\n\nadd orion/meeting\nwhen: every fri 10:00\nwhere: B12');
  const said = (text, lang) => toPlain(problemsText(editor.propose(ANA, text).problems, { weeks: [], today: TODAY, lang }, text)).split('\n').slice(1).join('\n');
  const all = 'when, where, for, kind, certainty, until, points, text, note';
  for (const [text, english, romanian] of [
    // the name of a field
    ['add atlas/a\nloc: x\ntext: y', 'loc: x: there is no field loc. A place goes in where: x.', 'loc: x: nu există câmpul loc. Locul se scrie where: x.'],
    ['add atlas/a\nprofesor: Ion\ntext: y', `profesor: Ion: there is no field profesor. The fields are ${all} and url. What fits none of them goes in text.`, `profesor: Ion: nu există câmpul profesor. Câmpurile sunt ${all} și url. Ce nu se potrivește la niciunul se scrie în text.`],
    ['add atlas/a\ngrupe: 101 102\ntext: y', 'grupe: 101 102: there is no field grupe. Groups go in for: 101, 102.', 'grupe: 101 102: nu există câmpul grupe. Grupele se scriu for: 101, 102.'],
    ['add atlas/a\ntip: examen\ntext: y', 'tip: examen: there is no field tip. kind can be event, deadline, rule, link or info. It can also be left out.', 'tip: examen: nu există câmpul tip. kind poate fi event (eveniment), deadline (termen), rule (regulă), link sau info. Poate și lipsi.'],
    ['add atlas/a\ntermen: 20.11', 'termen: 20.11: there is no field termen. Write kind: deadline, and under it when: 20.11.', 'termen: 20.11: nu există câmpul termen. Scrie kind: deadline și sub el when: 20.11.'],
    ['add atlas/a\nkind: deadline\ndeadline: 20.11', 'deadline: 20.11: there is no field deadline. A time goes in when: 20.11.', 'deadline: 20.11: nu există câmpul deadline. Data și ora se scriu when: 20.11.'],
    ['add atlas/a\nwhen: 20.11\ntime: 10:00', 'time: 10:00: there is no field time. The day and the hours go together: when: 20.11 10:00.', 'time: 10:00: nu există câmpul time. Ziua și ora se scriu împreună: when: 20.11 10:00.'],
    ['alias atlas\nname: birou', 'name: birou: there is no field name. alias takes only to: birou.', 'name: birou: nu există câmpul name. alias primește doar to: birou.'],
    ['add atlas/a\nwhen 20.01 10:00', 'when 20.01 10:00: put a colon after when: when: 20.01 10:00.', 'when 20.01 10:00: pune două puncte după when: when: 20.01 10:00.'],
    ['add atlas/a\nwhen: 20.11\nBring a pen.', 'Bring a pen.: put a field in front of it, such as text: Bring a pen..', 'Bring a pen.: pune un câmp în fața lui, de exemplu text: Bring a pen..'],
    ['add atlas/a\nhttps://example.org/x', 'https://example.org/x: put a field in front of it, such as url: https://example.org/x.', 'https://example.org/x: pune un câmp în fața lui, de exemplu url: https://example.org/x.'],
    ['add atlas/a\nname: Atlas: exam\ntext: y', 'name: Atlas: exam: there is no field name. The name goes on the first line, after add.', 'name: Atlas: exam: nu există câmpul name. Numele se scrie pe primul rând, după add.'],
    ['update #4\nnume: Orion/întâlnire', 'nume: Orion/întâlnire: there is no field nume. A name cannot be changed. Take this one out with retire #4, and save it again with add and the right name.', 'nume: Orion/întâlnire: nu există câmpul nume. Un nume nu poate fi schimbat. Scoate-l pe acesta cu retire #4 și salvează din nou cu add și numele potrivit.'],
    // a field that the verb does not take
    ['cancel #4\nwhen: 15.01', 'when: 15.01: cancel is for good, so it takes no when. To leave out one day, write update #4 and under it note: not on 15 January.', 'when: 15.01: cancel anulează definitiv, așa că nu primește when. Ca să anulezi o singură zi, scrie update #4 și sub el note: nu pe 15 ianuarie.'],
    ['cancel Orion: meeting\ndata: vineri 8 ianuarie', 'data: vineri 8 ianuarie: cancel is for good, so it takes no when. To leave out one day, write update Orion: meeting and under it note: not on 8 January.', 'data: vineri 8 ianuarie: cancel anulează definitiv, așa că nu primește when. Ca să anulezi o singură zi, scrie update Orion: meeting și sub el note: nu pe 8 ianuarie.'],
    ['cancel #4\ntext: Ana is ill.', 'text: Ana is ill.: cancel is for good and takes only note: Ana is ill.. To change something, write update #4.', 'text: Ana is ill.: cancel anulează definitiv și primește doar note: Ana is ill.. Ca să schimbi ceva, scrie update #4.'],
    ['move #4\ntext: x', 'text: x: move changes only the time and the place. Write update #4 instead of move #4.', 'text: x: move schimbă doar data, ora și locul. Scrie update #4 în loc de move #4.'],
    ['retire #4\nnote: x', 'note: x: retire takes nothing under it. Leave this line out, or write update #4 to change something.', 'note: x: retire nu primește nimic sub el. Șterge rândul sau scrie update #4 ca să schimbi ceva.'],
    ['link Orar\nurl: https://example.org/x', 'url: https://example.org/x: link only ties two names together. To save an address, write add Orar and under it url: https://example.org/x.', 'url: https://example.org/x: link doar leagă două nume. Ca să salvezi o adresă, scrie add Orar și sub el url: https://example.org/x.'],
    // the shape of a change
    ['add atlas/a when: 20.11 where: B12', 'add atlas/a when: 20.11 where: B12: write each part on its own line: add atlas/a, when: 20.11, where: B12.', 'add atlas/a when: 20.11 where: B12: scrie fiecare parte pe rândul ei: add atlas/a, when: 20.11, where: B12.'],
    ['add atlas/a\nwhen: 20.11 10:00, where: B12', 'when: 20.11 10:00, where: B12: write each part on its own line: when: 20.11 10:00, where: B12.', 'when: 20.11 10:00, where: B12: scrie fiecare parte pe rândul ei: when: 20.11 10:00, where: B12.'],
    ['add atlas/a\n\nwhen: 20.11', 'when: 20.11: the empty line above separates it from add atlas/a. Remove the empty line.', 'when: 20.11: rândul gol de deasupra îl desparte de add atlas/a. Șterge rândul gol.'],
    ['add atlas/a\nwhen: every mon 10:00\nfor: 101\nwhen: every tue 10:00\nfor: 102', 'for: 102: for can be there only once, for all the times. Write the groups of one time after it: when: every tue 10:00 (102).', 'for: 102: for poate apărea o singură dată, pentru toate orele. Grupele unei singure ore se scriu după ea: when: every tue 10:00 (102).'],
    ['add atlas/a\ntext: One.\nupdate the list too', 'update the list too: write under it what changes, such as when: 22.01 14:00 or where: Room 2. If this line belongs to the text above it, put a space in front of it.', 'update the list too: scrie dedesubt ce se schimbă, de exemplu when: 22.01 14:00 sau where: Sala 2. Dacă rândul acesta ține de textul de deasupra, pune un spațiu în fața lui.'],
    ['add atlas/a\nuntil: 20.11', 'add atlas/a: until is only the last day on which it is shown. The day itself goes in when: 20.11.', 'add atlas/a: until e doar ultima zi în care apare. Data se scrie when: 20.11.'],
    // what a field can have
    ['add atlas/a\ntext: x\nfor: 101 102', 'for: 101 102: put commas between the groups: for: 101, 102.', 'for: 101 102: pune virgule între grupe: for: 101, 102.'],
    ['add atlas/a\nwhen: 20.11 10:00 (101 102)', 'when: 20.11 10:00 (101 102): put commas between the groups: when: 20.11 10:00 (101, 102).', 'when: 20.11 10:00 (101 102): pune virgule între grupe: when: 20.11 10:00 (101, 102).'],
    ['add atlas/a\nwhen: 14:00 20.11', 'when: 14:00 20.11: write it like this: when: 20.11 14:00.', 'when: 14:00 20.11: scrie așa: when: 20.11 14:00.'],
    ['add atlas/a\nwhen: 19.11 14', 'when: 19.11 14: write it like this: when: 19.11 14:00.', 'when: 19.11 14: scrie așa: when: 19.11 14:00.'],
    ['add atlas/a\nwhen: vineri 2-4pm', 'when: vineri 2-4pm: a weekday needs its date: when: vineri 13.11 14:00-16:00. If it is every week, write when: în fiecare vineri 14:00-16:00.', 'when: vineri 2-4pm: pe lângă ziua săptămânii trebuie și data: when: vineri 13.11 14:00-16:00. Dacă e în fiecare săptămână, scrie when: în fiecare vineri 14:00-16:00.'],
    ['add atlas/a\nwhen: joi 20.11', 'when: joi 20.11: 20 November is a Friday, not a Thursday. Correct the day or the date.', 'when: joi 20.11: 20 noiembrie e vineri, nu joi. Corectează ziua sau data.'],
    ['add atlas/a\nwhen: vineri 10:00', 'when: vineri 10:00: a weekday needs its date: when: vineri 13.11 10:00. If it is every week, write when: în fiecare vineri 10:00.', 'when: vineri 10:00: pe lângă ziua săptămânii trebuie și data: when: vineri 13.11 10:00. Dacă e în fiecare săptămână, scrie when: în fiecare vineri 10:00.'],
    ['add atlas/a\nwhen: 5 oct - 10 jul', 'when: 5 oct - 10 jul: the end has to come after the start. If it does, write its year too: when: 5 oct - 10 jul 2027.', 'when: 5 oct - 10 jul: sfârșitul trebuie să fie după început. Dacă așa e, scrie și anul lui: when: 5 oct - 10 jul 2027.'],
    ['add atlas/a\nwhen: 28.09 - 30.06', 'when: 28.09 - 30.06: the end has to come after the start. If it does, write its year too: when: 28.09 - 30.06.2027.', 'when: 28.09 - 30.06: sfârșitul trebuie să fie după început. Dacă așa e, scrie și anul lui: when: 28.09 - 30.06.2027.'],
    ['add atlas/a\nwhen: 5.10.2026 - 10.07', 'when: 5.10.2026 - 10.07: the end has to come after the start. If it does, write its year too: when: 5.10.2026 - 10.07.2027.', 'when: 5.10.2026 - 10.07: sfârșitul trebuie să fie după început. Dacă așa e, scrie și anul lui: when: 5.10.2026 - 10.07.2027.'],
    ['add atlas/a\nwhen: 1 jan - 31 dec', 'when: 1 jan - 31 dec: the end has to come after the start. If it does, write its year too: when: 1 jan - 31 dec 2027.', 'when: 1 jan - 31 dec: sfârșitul trebuie să fie după început. Dacă așa e, scrie și anul lui: when: 1 jan - 31 dec 2027.'], // and not the year that has nearly passed
    ...['21.01 - 19.01', '19.01 - 19.01', '22.01 16-14', 'week 14-13'].map((when) => [`add atlas/a\nwhen: ${when}`, `when: ${when}: the end has to come after the start.`, `when: ${when}: sfârșitul trebuie să fie după început.`]),
    ['add atlas/a\nwhen: 5 oct - 10 jul 9:00-17:00', 'when: 5 oct - 10 jul 9:00-17:00: the end has to come after the start. If it ends after midnight, write only the start.', 'when: 5 oct - 10 jul 9:00-17:00: sfârșitul trebuie să fie după început. Dacă se termină după miezul nopții, scrie doar începutul.'],
    ['add atlas/a\nwhen: 31.11', 'when: 31.11: there is no such day. Check the date.', 'when: 31.11: nu există o asemenea zi. Verifică data.'],
    ['add atlas/a\ntext: x\nuntil: 22.01 14:00', 'until: 22.01 14:00: write only a date: until: 22.01.', 'until: 22.01 14:00: scrie doar data: until: 22.01.'],
    ['add atlas/a\ntext: x\nuntil: later', 'until: later: write only a date, such as until: 22.01.', 'until: later: scrie doar data, de exemplu until: 22.01.'],
    ['add atlas/a\ntext: x\npoints: 10 din 100', 'points: 10 din 100: write only a number: points: 10.', 'points: 10 din 100: scrie doar un număr: points: 10.'],
    ['add atlas/a\nurl: Orar: example.org/x', 'url: Orar: example.org/x: write it like this: url: Orar = https://example.org/x.', 'url: Orar: example.org/x: scrie așa: url: Orar = https://example.org/x.'],
    // what a change is about
    ['update orion/test\ntext: x', 'update orion/test: nothing is saved under this name. jarvis list orion shows the names and the numbers. Something new begins with add.', 'update orion/test: nu e nimic salvat sub numele acesta. jarvis list orion arată numele și numerele. Ceva nou începe cu add.'],
    ['cancel 4', 'cancel 4: write a number with #: cancel #4.', 'cancel 4: scrie un număr cu #: cancel #4.'],
    [
      'cancel atlas/invoice',
      'cancel atlas/invoice: more than one is saved under this name. Write the number of the right one instead of the name:\n   #1: Thursday, 19 November, 17:00 (groups 101, 102)\n   #2: Send it to the office on the second floo [...]\n   #3: https://example.org/form',
      'cancel atlas/invoice: sunt mai multe cu numele acesta. În locul numelui scrie numărul potrivit:\n   #1: joi, 19 noiembrie, ora 17:00 (grupele 101, 102)\n   #2: Send it to the office on the second floo [...]\n   #3: https://example.org/form',
    ],
    ['move #1\nwas: 20.11\nwhen: 21.11', 'move #1: was does not fit what is saved for #1: Thursday, 19 November, 17:00. Correct that line or leave it out.', 'move #1: was nu se potrivește cu ce e salvat la #1: joi, 19 noiembrie, ora 17:00. Corectează rândul acela sau șterge-l.'],
  ]) {
    assert.equal(said(text, 'en'), `- ${english}`);
    assert.equal(said(text, 'ro'), `- ${romanian}`);
  }
});

test('present: a name that is gone, or is only a part of one, leads to what can be written', () => {
  const { editor, save } = setup();
  save('add atlas/meeting\nwhen: 19.11\n\nadd orion/plan\ntext: x\n\nadd nova\ntext: x');
  save('retire orion/plan');
  save('retire nova');
  const said = (text, lang) => toPlain(problemsText(editor.propose(ANA, text).problems, { weeks: [], today: TODAY, lang }, text)).split('\n').slice(1).join('\n');
  assert.equal(said('update atlas\nnote: x', 'en'), '- update atlas: atlas is not a whole name. jarvis list atlas shows the whole names and the numbers.');
  assert.equal(said('cancel atlas', 'ro'), '- cancel atlas: atlas nu e un nume întreg. jarvis list atlas arată numele întregi și numerele.');
  const GONE = 'was taken out of the answers, so it cannot be changed.';
  assert.equal(said('update #2\nnote: x', 'en'), `- update #2: #2 ${GONE} jarvis list #2 shows what it had. To save it again, begin with add.`);
  assert.equal(said('move orion/plan\nwhen: 20.11', 'en'), `- move orion/plan: #2 ${GONE} jarvis list #2 shows what it had. To save it again, begin with add.`);
  assert.equal(said('update nova\nnote: x', 'ro'), '- update nova: #3 a fost scos din răspunsuri, așa că nu mai poate fi schimbat. jarvis list #3 arată ce avea. Ca să îl salvezi din nou, începe cu add.');
  assert.match(said('update #9\nnote: x', 'en'), /^- update #9: there is no #9\b/);
});

test('present: several days on one line are each given their own', () => {
  const { editor, save } = setup();
  save('add atlas/meeting\nwhen: every fri 10:00');
  const said = (text, lang) => toPlain(problemsText(editor.propose(ANA, text).problems, { weeks: [], today: TODAY, lang }, text)).split('\n').slice(1).join('\n');
  assert.equal(said('add atlas/visit\nwhen: 20.11, 21.11 10:00', 'en'), '- when: 20.11, 21.11 10:00: each day goes on its own line: when: 20.11 10:00 and under it when: 21.11 10:00.');
  assert.equal(said('add atlas/visit\nwhen: marți și joi 14:00', 'ro'), '- when: marți și joi 14:00: fiecare zi se scrie pe rândul ei: when: în fiecare marți 14:00 și sub el when: în fiecare joi 14:00.');
  // And a day that is left out is a note.
  assert.equal(said('update #1\nexcept: 20.11', 'en'), '- except: 20.11: there is no field except. To leave out one day, write note: not on 20 November.');
  assert.equal(said('update #1\nskip: Friday', 'en'), '- skip: Friday: there is no field skip. To leave out one day, write note: not on 15 January.');
  assert.equal(said('update #1\nfără: vineri 20.11', 'ro'), '- fără: vineri 20.11: nu există câmpul fără. Ca să lași pe dinafară o zi, scrie note: nu pe 20 noiembrie.');
  assert.equal(said('update #1\nnot on 20.11', 'en'), '- not on 20.11: put it in a note: note: not on 20 November.');
  assert.equal(said('update #1\nnu pe: 20 noiembrie', 'ro'), '- nu pe: 20 noiembrie: pune-l într-o notă: note: nu pe 20 noiembrie.');
  assert.equal(said('update #1\nNu uitați planul.', 'ro'), '- Nu uitați planul.: pune un câmp în fața lui, de exemplu text: Nu uitați planul..');
  assert.equal(said('update #1\nwhen: not on 20.11', 'en'), '- when: not on 20.11: to leave out one day, keep the time as it is and write note: not on 20 November.');
});

test('present: the words people use for a field lead to the right one', () => {
  const { editor } = setup();
  const words = {
    when: ['time', 'date', 'day', 'hour', 'data', 'ziua', 'ora', 'când', 'Cand'],
    where: ['room', 'place', 'location', 'loc', 'sala', 'unde', 'LOC'],
    for: ['group', 'groups', 'grupa', 'grupe', 'grupele', 'pentru'],
    kind: ['type', 'tip', 'fel'],
    certainty: ['status', 'state', 'stare', 'sigur', 'sure'],
    until: ['end', 'expires', 'până', 'pana', 'până la', '*pana la*'],
    points: ['point', 'score', 'puncte', 'punctaj'],
    text: ['description', 'details', 'message', 'descriere', 'detalii', 'mesaj'],
    note: ['nota', 'notă', 'comment', 'comentariu', 'observații', 'remark'],
    url: ['link', 'links', 'adresa', 'adresă'],
  };
  for (const [field, list] of Object.entries(words)) {
    for (const word of list) {
      const text = `add atlas/a\n${word}: x\ntext: y`;
      const { problems } = editor.propose(ANA, text);
      assert.deepEqual(problems, [{ line: 2, code: 'unknown-field', value: word.replaceAll('*', '') }]);
      const [, instead] = toPlain(problemsText(problems, { weeks: [], today: TODAY }, text)).split(/there is no field [^.]+\. /);
      assert.match(instead, new RegExp(`^(?:[^:]* go(?:es)? [^:]*\\b${field}: |${field} (?:can be|is) )`), word);
    }
  }
});

test('present: the line is cut when it is long, and named by its number when the text is not given', () => {
  const { editor } = setup();
  const cal = { weeks: [], today: TODAY };
  const shown = (text, lang) => toPlain(problemsText(editor.propose(ANA, text).problems, { ...cal, lang }, text)).split('\n')[1];
  assert.ok(shown('add atlas/a\ntext: x\nkind: 1234567890 1234567890 1234567890 a').startsWith('- kind: 1234567890 1234567890 1234567890 a: kind can be '), 'forty characters');
  assert.ok(shown('add atlas/a\ntext: x\nkind: 1234567890 1234567890 1234567890 ab').startsWith('- kind: 1234567890 1234567890 1234567890 a [...]: kind can be '));
  const { problems } = editor.propose(ANA, 'add atlas/a\nloc: B12\ntext: x');
  assert.equal(toPlain(problemsText(problems, cal)), 'Nothing was saved:\n- line 2: there is no field loc. A place goes in, for example, where: Room 2.');
  assert.equal(toPlain(problemsText(problems, { ...cal, lang: 'ro' })), 'Nu am salvat nimic:\n- rândul 2: nu există câmpul loc. Locul se scrie, de exemplu, where: Sala 2.');
  // What was typed cannot end the code around it.
  const typed = 'add atlas/a\nloc: `B12`\ntext: x';
  assert.equal((toWhatsApp(problemsText(editor.propose(ANA, typed).problems, cal, typed)).match(/`(?!\u200b)/g) ?? []).length, 6);
});
