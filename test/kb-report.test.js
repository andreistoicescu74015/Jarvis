import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { labeller, previewText } from '../src/kb/present.js';
import { changesText, savesOf, savesText } from '../src/kb/report.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-12-22'; // a Tuesday
const FIRST = { weeks: buildWeeks('2026-10-05', 14, [{ from: '2026-12-21', to: '2027-01-03' }]), breaks: [{ from: '2026-12-21', to: '2027-01-03' }] };
const LATER = { weeks: buildWeeks('2026-10-12', 14, []), breaks: [] };

/** A base with a clock that moves one minute at each save. `told` is what the owner reads about the newest saves. */
function setup(t) {
  const clock = { now: new Date(2026, 11, 22, 9).getTime() };
  t.mock.timers.enable({ apis: ['Date'], now: clock.now });
  const store = createStore();
  t.after(() => store.close());
  const { kb } = store;
  const editor = createEditor(kb, { isAdmin: () => true, today: () => TODAY });
  const who = (by) => ({ by, chatId: by });
  const plan = (text, by = 'ana') => {
    const made = typeof text === 'string' ? editor.propose(who(by), text) : editor.proposeCalendar(who(by), text, 'weeks');
    assert.equal(made.problems, undefined, JSON.stringify(made.problems));
    return made;
  };
  const tick = () => t.mock.timers.setTime((clock.now += 60_000));
  const save = (text, by = 'ana') => {
    tick();
    plan(text, by);
    editor.confirm(who(by));
  };
  const undo = (by = 'ana') => {
    tick();
    editor.undo(who(by));
  };
  const opts = { today: TODAY, nameOf: (id) => `+${id}` };
  const newest = (count) => savesOf(kb.batchesSince(0).slice(0, count), kb);
  const full = (count) => changesText(newest(count), kb, opts);
  const told = (count) => toPlain(full(count));
  /** The same without the line that says who and when. */
  const changes = (count) => told(count).split('\n').slice(1);
  const short = (count) => toPlain(savesText(newest(count), kb, opts)).split('\n');
  return { kb, plan, save, undo, full, told, changes, short, clock };
}

test('changes: a changed entry has who, when, which one, and each changed field before and after, as in the preview', (t) => {
  const { kb, plan, save, told } = setup(t);
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 2\npoints: 3', 'boss');
  const made = plan('update #1\nwhen: 15.01 11:00\npoints: -\nnote: Bring a pen.');
  const [change] = toPlain(previewText(made, { ...kb.calendar(), today: TODAY }, labeller(kb))).split('\n\nSend');
  save('update #1\nwhen: 15.01 11:00\npoints: -\nnote: Bring a pen.');
  assert.equal(told(1), [
    '+ana, 22 December, 09:02',
    '- Update #1, Atlas: meeting',
    '   when: Friday, 15 January 2027, 11:00 (was: Thursday, 14 January 2027, 10:00)',
    '   points: removed (was: 3)',
    '   note: Bring a pen.',
  ].join('\n'));
  assert.ok(told(1).includes(change.replace('1. ', '- ')), change);
});

test('changes: a new entry has what it says, and what is created on the side has no line', (t) => {
  const { save, changes } = setup(t);
  save('add orion/exam/room\nkind: deadline\nwhen: 15.01 23:59\nwhere: Hall\ntext: Bring a pen.');
  assert.deepEqual(changes(1), [
    '- Add #1 to Orion: exam: room (orion/exam/room)',
    '   kind: deadline',
    '   when: Friday, 15 January 2027, 23:59',
    '   where: Hall',
    '   text: Bring a pen.',
  ]);
});

test('changes: what was cancelled, retired or taken back is shown the way it was', (t) => {
  const { save, undo, told, changes } = setup(t);
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 2', 'boss');
  const WAS = ['   kind: event', '   when: Thursday, 14 January 2027, 10:00', '   where: Room 2'];

  save('cancel #1\nnote: No room.');
  assert.deepEqual(changes(1), ['- Cancel #1, Atlas: meeting', ...WAS, '   note: No room.']);
  undo('dan');
  assert.match(told(1), /^\+dan, 22 December, 09:03, with undo\n/);
  assert.deepEqual(changes(1), ['- Undo #1, Atlas: meeting', '   no longer cancelled', ...WAS, '   note: removed (was: No room.)']);
  save('retire #1');
  assert.deepEqual(changes(1), ['- Retire #1, Atlas: meeting', ...WAS]);
  undo();
  assert.deepEqual(changes(1), ['- Undo #1, Atlas: meeting', '   it is back', ...WAS]);
  save('move #1\nwhere: Room 3');
  undo();
  assert.deepEqual(changes(1), ['- Undo #1, Atlas: meeting', '   where: Room 2 (was: Room 3)']);
  undo(); // of what the owner added
  assert.deepEqual(changes(1), ['- Undo #1, Atlas: meeting', '   it was new, and is removed', ...WAS]);
});

test('changes: other names, links and new week numbers are changes, also when they are taken back', (t) => {
  const { save, undo, changes, short } = setup(t);
  save('add atlas/meeting\ntext: x\n\nadd orion/exam\ntext: y', 'boss');
  save('alias atlas\nto: New Office, HQ\n\nlink atlas\nto: orion');
  assert.deepEqual(changes(1), ['- Atlas is also called: new office, hq', '- Link Atlas to: Orion']);
  assert.equal(short(1)[1], '- 22 December: Atlas, other names, and 1 more');
  undo('dan');
  assert.deepEqual(changes(1), ['- Unlink Atlas from: Orion', '- Atlas is no longer called: hq, new office']);
  assert.equal(short(1)[1], '- 22 December: Atlas, links, undone, and 1 more');
  save(FIRST);
  assert.deepEqual(changes(1), ['- Number the weeks: week 1 starts on 5 October 2026, week 14 on 18 January 2027; breaks: 21 December 2026 - 3 January 2027 (was: not numbered)']);
  assert.equal(short(1)[1], '- 22 December: the numbered weeks');
  undo();
  assert.match(changes(1)[0], /^- Take the numbers off the weeks \(was: week 1 starts on 5 October 2026, week 14 on /);
  assert.equal(short(1)[1], '- 22 December: the numbered weeks, undone');
});

test('changes: new week numbers come with the entries that moved, as they were then', (t) => {
  const { kb, save, changes } = setup(t);
  save(FIRST);
  save('add atlas/review\nwhen: week 13\n\nadd atlas/party\nwhen: 20.01\n\nadd atlas/plan\nwhen: week 13');
  save('cancel #3');
  save(LATER);
  save('move #1\nwhen: week 2\n\nretire #3'); // changed since
  assert.deepEqual(changes(2).slice(-4), [
    '- Number the weeks: week 1 starts on 12 October 2026, week 14 on 11 January 2027; no breaks (was: week 1 starts on 5 October 2026, week 14 on 18 January 2027; breaks: 21 December 2026 - 3 January 2027)',
    '   these move with them:',
    '   #1, Atlas: review: week 13 (4-10 January 2027) (was: week 13 (11-17 January 2027))',
    '   #3, Atlas: plan: week 13 (4-10 January 2027) (was: week 13 (11-17 January 2027))',
  ]);
  save(LATER); // the same weeks again
  assert.deepEqual(savesOf(kb.batchesSince(0).slice(0, 1), kb), []);
  save(Array.from({ length: 13 }, (_, n) => `add atlas/r${n}\nwhen: week 13`).join('\n\n'));
  save(FIRST);
  assert.equal(changes(1).filter((l) => l.startsWith('   #')).length, 10);
  assert.equal(changes(1).at(-1), '   and 4 more'); // of the 13, and #1
});

test('changes: the newest save comes first, each with who made it and when', (t) => {
  const { save, told } = setup(t);
  save('add atlas/a\ntext: one');
  save('add atlas/b\ntext: two\n\nadd atlas/c\ntext: three', 'dan');
  assert.deepEqual(told(2).split('\n').filter((l) => /^\+|text/.test(l)), ['+dan, 22 December, 09:02', '   text: two', '   text: three', '+ana, 22 December, 09:01', '   text: one']);
});

test('changes: a long list is cut and says how many more there are, and what is too long for a message hides no other', (t) => {
  const { save, told, full } = setup(t);
  const long = 'word '.repeat(400).trim();
  save(Array.from({ length: 60 }, (_, n) => `add s${n}/a\ntext: ${long}\nnote: ${long}\nwhere: ${long}`).join('\n\n'));
  assert.ok(full(1).length < 6000, String(full(1).length));
  const shown = told(1).match(/^- /gm).length;
  assert.ok(shown > 2);
  assert.match(told(1), new RegExp(`\\nand ${60 - shown} more$`));
  save(`add ${'k'.repeat(60_000)}/a\ntext: x\n\nadd b/b\ntext: y`);
  assert.match(told(1), /09:02\n- Add #62 to B: b \(b\/b\)\n {3}kind: info\n {3}text: y\nand 1 more$/);
});

test('changes: a cut value shows the place where it was changed', (t) => {
  const { save, changes } = setup(t);
  const text = 'word '.repeat(200);
  save(`add atlas/rules\ntext: ${text}starts at nine`);
  save(`fix #1\ntext: ${text}starts at ten`);
  assert.match(changes(1)[1], /^ {3}text: \[\.\.\.\] .*word starts at ten \(was: \[\.\.\.\] .*word starts at nine\)$/);
  save(`fix #1\ntext: ${text}starts at ten or later`);
  assert.match(changes(1)[1], /starts at ten or later \(was: \[\.\.\.\] .*starts at ten\)$/);
});

test('saves: a line with the total of each person, and one for each of the five newest saves', (t) => {
  const { save, undo, short } = setup(t);
  save(`add ${'atlas-'.repeat(10)}x/plan\ntext: one`);
  save('add atlas/meeting\nwhen: 14.01', 'dan');
  save('alias atlas\nto: hq\n\nmove #2\nwhen: 15.01');
  undo('dan');
  save('cancel #2');
  save('add nova/a\ntext: x\n\nadd nova/b\ntext: x\n\nadd nova/c\ntext: x');
  assert.deepEqual(short(), [
    '+ana, 4 saves',
    '- 22 December: #3 Nova: a, added, and 2 more',
    '- 22 December: #2 Atlas: meeting, cancelled',
    '- 22 December: #2 Atlas: meeting, moved, and 1 more', // the entry, and not the other name that is first in the save
    '+dan, 2 saves',
    '- 22 December: #2 Atlas: meeting, undone, and 1 more',
    '- 22 December: #2 Atlas: meeting, added',
  ]);
  undo();
  undo();
  undo();
  assert.equal(short().filter((l) => l.startsWith('- ')).length, 5);
  assert.deepEqual(short().filter((l) => l.startsWith('+')), ['+ana, 7 saves', '+dan, 2 saves']);
  save(`fix #1\ntext: two`);
  assert.match(short(1)[1], /^- 22 December: #1 Atlas atlas atlas atlas atlas atlas atla \[\.\.\.\], fixed$/);
});

test('changes: what an admin wrote cannot inject formatting', (t) => {
  const { kb, save, full } = setup(t);
  save('add *atlas*/info\nwhen: 24.12\ntext: *important* _now_\nwhere: `Hall`\n\nalias atlas\nto: *HQ*');
  const bare = (text) => text.replaceAll('+ana', '');
  assert.doesNotMatch(bare(full(1)), /[*_`](?!\u200b)/);
  assert.doesNotMatch(bare(savesText(savesOf(kb.batchesSince(0), kb), kb, { today: TODAY, nameOf: () => '+ana' })), /[*_`](?!\u200b)/);
});
