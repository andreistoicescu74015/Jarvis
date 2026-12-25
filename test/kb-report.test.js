import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { labeller, previewText } from '../src/kb/present.js';
import { changesText, newsText, savesOf, savesText } from '../src/kb/report.js';
import { sayIn } from '../src/kb/words.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-12-22'; // a Tuesday
const FIRST = { weeks: buildWeeks('2026-10-05', 14, [{ from: '2026-12-21', to: '2027-01-03' }]), breaks: [{ from: '2026-12-21', to: '2027-01-03' }] };
const LATER = { weeks: buildWeeks('2026-10-12', 14, []), breaks: [] };

/** A base with a clock that moves one minute at each save. `told` is what the owner reads about the newest saves. */
function setup(t, lang = 'en') {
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
  const opts = { today: TODAY, lang, say: sayIn(lang), nameOf: (id) => `+${id}` };
  const newest = (count) => savesOf(kb.batchesSince(0).slice(0, count), kb);
  const full = (count) => changesText(newest(count), kb, opts);
  const told = (count) => toPlain(full(count));
  /** The same without the line that says who and when. */
  const changes = (count) => told(count).split('\n').slice(1);
  const short = (count) => toPlain(savesText(newest(count), kb, opts)).split('\n');
  return { kb, opts, plan, save, undo, full, told, changes, short, clock };
}

test('changes: a changed entry has who, when, which one, and each changed field before and after, as in the preview', (t) => {
  const { kb, plan, save, told } = setup(t);
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 2\npoints: 3', 'boss');
  const made = plan('update #1\nwhen: 15.01 11:00\npoints: -\nnote: Bring a pen.');
  const [change] = toPlain(previewText(made, { ...kb.calendar(), today: TODAY }, labeller(kb))).split('\n\nNothing is saved yet');
  save('update #1\nwhen: 15.01 11:00\npoints: -\nnote: Bring a pen.');
  assert.equal(told(1), [
    '+ana, 22 December, 09:02',
    '- Change: Atlas: meeting (#1)',
    '   When: Friday, 15 January 2027, 11:00 (was: Thursday, 14 January 2027, 10:00)',
    '   Points: removed (was: 3)',
    '   Note: Bring a pen.',
  ].join('\n'));
  assert.ok(told(1).endsWith(`\n- ${change.replaceAll('\n', '\n   ')}`), change);
});

test('changes: a new entry has what it says, and what is created on the side has no line', (t) => {
  const { save, changes } = setup(t);
  save('add orion/exam/room\nkind: deadline\nwhen: 15.01 23:59\nwhere: Hall\ntext: Bring a pen.');
  assert.deepEqual(changes(1), [
    '- New: Orion: exam: room (#1)',
    '   Due: Friday, 15 January 2027, 23:59',
    '   Where: Hall',
    '   Text: Bring a pen.',
  ]);
});

test('changes: what was cancelled, retired or taken back is shown the way it was', (t) => {
  const { save, undo, told, changes } = setup(t);
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 2', 'boss');
  const WAS = ['   When: Thursday, 14 January 2027, 10:00', '   Where: Room 2'];

  save('cancel #1\nnote: No room.');
  assert.deepEqual(changes(1), ['- Cancel: Atlas: meeting (#1)', ...WAS, '   Note: No room.']);
  undo('dan');
  assert.match(told(1), /^\+dan, 22 December, 09:03, with undo\n/);
  assert.deepEqual(changes(1), ['- Taken back: Atlas: meeting (#1)', ...WAS, '   Note: removed (was: No room.)', '   It is no longer marked as cancelled.']);
  save('retire #1');
  assert.deepEqual(changes(1), ['- Remove from the answers: Atlas: meeting (#1)', ...WAS]);
  undo();
  assert.deepEqual(changes(1), ['- Taken back: Atlas: meeting (#1)', ...WAS, '   It is back in the answers.']);
  save('move #1\nwhere: Room 3');
  undo();
  assert.deepEqual(changes(1), ['- Taken back: Atlas: meeting (#1)', '   Where: Room 2 (was: Room 3)']);
  undo(); // of what the owner added
  assert.deepEqual(changes(1), ['- Taken back: Atlas: meeting (#1)', ...WAS, '   It is gone, because it was new.']);
});

test('changes: other names, links and new week numbers are changes, also when they are taken back', (t) => {
  const { save, undo, changes, short } = setup(t);
  save('add atlas/meeting\ntext: x\n\nadd orion/exam\ntext: y', 'boss');
  save('alias atlas\nto: New Office, HQ\n\nlink atlas\nto: orion');
  assert.deepEqual(changes(1), ['- Atlas is also called: new office, hq', '- Atlas is connected with: Orion']);
  assert.equal(short(1)[1], '- 22 December: Atlas, other names, and 1 more');
  undo('dan');
  assert.deepEqual(changes(1), ['- Atlas is no longer connected with: Orion', '- Atlas is no longer called: hq, new office']);
  assert.equal(short(1)[1], '- 22 December: Atlas, connections, taken back, and 1 more');
  save(FIRST);
  assert.deepEqual(changes(1), ['- Number the weeks: week 1 starts on 5 October 2026, week 14 on 18 January 2027; breaks: 21 December 2026 - 3 January 2027 (was: not numbered)']);
  assert.equal(short(1)[1], '- 22 December: the numbered weeks');
  undo();
  assert.match(changes(1)[0], /^- The weeks have no numbers any more \(was: week 1 starts on 5 October 2026, week 14 on /);
  assert.equal(short(1)[1], '- 22 December: the numbered weeks, taken back');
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
    '   These move with them:',
    '   - Atlas: review (#1): week 13 (4-10 January 2027) (was: week 13 (11-17 January 2027))',
    '   - Atlas: plan (#3): week 13 (4-10 January 2027) (was: week 13 (11-17 January 2027))',
  ]);
  save(LATER); // the same weeks again
  assert.deepEqual(savesOf(kb.batchesSince(0).slice(0, 1), kb), []);
  save(Array.from({ length: 13 }, (_, n) => `add atlas/r${n}\nwhen: week 13`).join('\n\n'));
  save(FIRST);
  assert.equal(changes(1).filter((l) => l.startsWith('   - ')).length, 10);
  assert.equal(changes(1).at(-1), '   and 4 more'); // of the 13, and #1
});

test('changes: the newest save comes first, each with who made it and when', (t) => {
  const { save, told } = setup(t);
  save('add atlas/a\ntext: one');
  save('add atlas/b\ntext: two\n\nadd atlas/c\ntext: three', 'dan');
  assert.deepEqual(told(2).split('\n').filter((l) => /^\+|Text/.test(l)), ['+dan, 22 December, 09:02', '   Text: two', '   Text: three', '+ana, 22 December, 09:01', '   Text: one']);
});

test('changes: a long list is cut and says how many more there are, and what does not fit any more hides no other', (t) => {
  const { save, told, full } = setup(t);
  const long = 'word '.repeat(400).trim();
  const many = Array.from({ length: 60 }, (_, n) => `add s${n}/a\ntext: ${long}\nnote: ${long}\nwhere: ${long}`);
  save(many.join('\n\n'));
  assert.ok(full(1).length < 6000, String(full(1).length));
  const shown = told(1).match(/^- /gm).length;
  assert.ok(shown > 2);
  assert.match(told(1), new RegExp(`\\nand ${60 - shown} more$`));
  save([...many, 'add b/b\ntext: y'].join('\n\n'));
  assert.match(told(1), new RegExp(`\\[\\.\\.\\.\\]\\n- New: B: b \\(#121\\)\\n {3}Text: y\\nand ${60 - shown} more$`));
  save(`add ${'k'.repeat(60_000)}/a\ntext: x\n\nadd b/b\ntext: y`); // a name is cut too
  assert.ok(full(1).length < 600, String(full(1).length));
});

test('changes: a cut value shows the place where it was changed', (t) => {
  const { save, changes } = setup(t);
  const text = 'word '.repeat(200);
  save(`add atlas/rules\ntext: ${text}starts at nine`);
  save(`fix #1\ntext: ${text}starts at ten`);
  assert.match(changes(1)[1], /^ {3}Text: \[\.\.\.\] .*word starts at ten \(was: \[\.\.\.\] .*word starts at nine\)$/);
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
    '- 22 December: #2 Atlas: meeting, moved, and 1 more, taken back later', // the entry, and not the other name that is first in the save
    '+dan, 2 saves',
    '- 22 December: #2 Atlas: meeting, taken back, and 1 more',
    '- 22 December: #2 Atlas: meeting, added',
  ]);
  undo();
  undo();
  undo();
  assert.equal(short().filter((l) => l.startsWith('- ')).length, 5);
  assert.deepEqual(short().filter((l) => l.startsWith('+')), ['+ana, 7 saves', '+dan, 2 saves']);
  save(`fix #1\ntext: two`);
  assert.match(short(1)[1], /^- 22 December: #1 Atlas atlas atlas atlas atlas atlas atla \[\.\.\.\], corrected$/);
});

test('saves and changes: what somebody took back later is marked, and nothing else is', (t) => {
  const { kb, opts, save, undo, told, short } = setup(t);
  const marked = () => told().split('\n').filter((l) => l.startsWith('+')).map((l) => l.replace(/^\+(\w+), 22 December, 09:/, '$1 '));
  save('add atlas/meeting\nwhen: 14.01');
  save('add orion\ntext: x', 'dan');
  assert.deepEqual(marked(), ['dan 02', 'ana 01']);
  undo('boss');
  assert.deepEqual(marked(), ['boss 03, with undo', 'dan 02, taken back later', 'ana 01']);
  assert.deepEqual(short(), ['+boss, 1 save', '- 22 December: #2 Orion, taken back', '+dan, 1 save', '- 22 December: #2 Orion, added, taken back later', '+ana, 1 save', '- 22 December: #1 Atlas: meeting, added']);
  // The owner reads only what others did, and has to see it too when he took it back himself.
  const others = () => savesOf(kb.batchesSince(0).filter((s) => s.by !== 'boss'), kb);
  assert.equal(toPlain(savesText(others(), kb, opts)).split('\n')[1], '- 22 December: #2 Orion, added, taken back later');
  undo('boss');
  assert.deepEqual(others().map((s) => s.isUndone), [true, true]);
  save('add atlas/meeting\nwhen: 14.01'); // saved again
  assert.deepEqual(others().map((s) => s.isUndone), [false, true, true]);
});

test('saves and changes: in Romanian too', (t) => {
  const { save, undo, told, changes, short } = setup(t, 'ro');
  save('add atlas/meeting\nwhen: 14.01 10:00\ncertainty: tentative\n\nadd atlas/plan\nkind: deadline\nwhen: week 13');
  save('move #1\nwhen: 15.01', 'dan');
  assert.deepEqual(changes(1), ['- Mutare: Atlas: meeting (#1)', '   Când: vineri, 15 ianuarie 2027 (înainte: joi, 14 ianuarie 2027, ora 10:00)']);
  undo('dan');
  assert.equal(told(1), '+dan, 22 decembrie, 09:03, cu undo\n- Salvare retrasă: Atlas: meeting (#1)\n   Când: joi, 14 ianuarie 2027, ora 10:00 (înainte: vineri, 15 ianuarie 2027)');
  save('cancel #1');
  save('retire #1\n\nalias atlas\nto: hq\n\nlink atlas\nto: atlas/plan');
  assert.deepEqual(changes(1).slice(0, 1).concat(changes(1).slice(-2)), ['- Scoatere din răspunsuri: Atlas: meeting (#1)', '- Atlas se mai numește: hq', '- Atlas are legătură cu: Atlas: plan']);
  assert.deepEqual(short(), [
    '+ana, 3 salvări',
    '- 22 decembrie: #1 Atlas: meeting, scoatere din răspunsuri, și încă 2',
    '- 22 decembrie: #1 Atlas: meeting, anulare',
    '- 22 decembrie: #1 Atlas: meeting, adăugare, și încă 1',
    '+dan, 2 salvări',
    '- 22 decembrie: #1 Atlas: meeting, salvare retrasă',
    '- 22 decembrie: #1 Atlas: meeting, mutare, salvare retrasă ulterior',
  ]);
  save(FIRST);
  save(LATER);
  assert.deepEqual(changes(1), [
    '- Numerotarea săptămânilor: săptămâna 1 începe pe 12 octombrie 2026, săptămâna 14 pe 11 ianuarie 2027; fără pauze (înainte: săptămâna 1 începe pe 5 octombrie 2026, săptămâna 14 pe 18 ianuarie 2027; pauze: 21 decembrie 2026 - 3 ianuarie 2027)',
    '   Odată cu ele se mută:',
    '   - Atlas: plan (#2): săptămâna 13 (4-10 ianuarie 2027) (înainte: săptămâna 13 (11-17 ianuarie 2027))',
  ]);
  assert.equal(short(1)[1], '- 22 decembrie: numerotarea săptămânilor');
  for (let n = 0; n < 15; n++) save(`add s${n}\ntext: x`);
  assert.equal(short()[0], '+ana, 20 de salvări');
  assert.equal(short(1)[0], '+ana, 1 salvare');
});

test('news: each entry once, as it is now and by the day it was saved, without who changed it', (t) => {
  const { kb, save, undo, clock } = setup(t);
  const news = (lang = 'en') => toPlain(newsText(kb, { ...kb.calendar(), today: TODAY, lang }, labeller(kb)));
  assert.equal(news(), '');
  clock.now -= 3 * 86_400_000;
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 5\n\nadd atlas/rules\ntext: Come on time.');
  save('add orion/exam\nwhen: 18.01\n\nadd orion/old\nwhen: 20.12\n\nadd orion/gone\ntext: x');
  save('retire #5');
  clock.now += 2 * 86_400_000;
  save('update #2\ntext: Come on time, please.', 'dan');
  clock.now += 86_400_000;
  save('move #1\nwhen: 15.01 10:00', 'dan');
  save('cancel #3');
  assert.equal(news(), [
    'Saved on 22 December:', '- Orion: exam (cancelled): Monday, 18 January 2027', '- Atlas: meeting (moved): Friday, 15 January 2027, 10:00, Room 5 (was: Thursday, 14 January 2027, 10:00)', '',
    'Saved on 21 December:', '- Atlas: rules (changed): Come on time, please.',
  ].join('\n'));
  undo();
  assert.equal(news('ro').split('\n')[1], '- Orion: exam (schimbat): luni, 18 ianuarie 2027');
  save(Array.from({ length: 9 }, (_, n) => `add nova/plan-${n + 1}\ntext: x`).join('\n\n'));
  assert.match(news(), /^Saved on 22 December:\n- Nova: plan 1 \(new\): x\n- Nova: plan 2 [\s\S]+\n- Orion: exam [^\n]+\n\nAnd 2 more, about Atlas\. Ask about one of them, such as jarvis atlas\.$/);
  assert.match(news('ro'), /\n\nȘi încă 2, despre Atlas\. Întreabă despre unul din ele, de exemplu jarvis atlas\.$/);
});

test('news: the question about what is left out has a name that is also an everyday word in capitals', (t) => {
  const { kb, save } = setup(t);
  const last = (lang) => toPlain(newsText(kb, { ...kb.calendar(), today: TODAY, lang }, labeller(kb))).split('\n').at(-1);
  save('add IT/helpdesk\ntext: Room 3.');
  save(Array.from({ length: 10 }, (_, n) => `add nova/plan-${n + 1}\ntext: x`).join('\n\n'));
  assert.equal(last('en'), 'And one more, about IT: jarvis IT.');
  assert.equal(last('ro'), 'Și încă ceva, despre IT: jarvis IT.');
  save(Array.from({ length: 10 }, (_, n) => `add IT/plan-${n + 1}\ntext: x`).join('\n\n'));
  assert.equal(last('en'), 'And 11 more, about Nova. Ask about one of them, such as jarvis nova.');
});

test('news: what is due, what is not certain, the value before and the note stand beside each other', (t) => {
  const { kb, save } = setup(t);
  const news = (lang) => toPlain(newsText(kb, { ...kb.calendar(), today: TODAY, lang }, labeller(kb))).split('\n').slice(1);
  save('add atlas/report\nkind: deadline\nwhen: 14.01\ncertainty: tentative');
  assert.deepEqual(news('en'), ['- Atlas: report (new, not confirmed): due Thursday, 14 January 2027']);
  assert.deepEqual(news('ro'), ['- Atlas: report (nou, neconfirmat): termen joi, 14 ianuarie 2027']);
  save('update #1\ncertainty: confirmed');
  assert.deepEqual(news('en'), ['- Atlas: report (changed): due Thursday, 14 January 2027 (was: not confirmed)']);
  save('update #1\nnote: Bring two copies.');
  assert.match(news('en')[0], /^- Atlas: report \(changed\): due Thursday, 14 January 2027.*\. Bring two copies\.$/);
  save('cancel #1\nnote: No room.');
  assert.deepEqual(news('en'), ['- Atlas: report (cancelled): due Thursday, 14 January 2027. No room.']);
});

test('news: the old place stands beside the new one, and what was corrected or taken back is not told again', (t) => {
  const { kb, save, undo } = setup(t);
  const news = () => toPlain(newsText(kb, { ...kb.calendar(), today: TODAY, lang: 'en' }, labeller(kb))).split('\n')[1];
  save('add atlas/meeting\nwhen: 14.01 10:00\nwhere: Room 5');
  save('move #1\nwhere: Room 7');
  assert.equal(news(), '- Atlas: meeting (moved): Thursday, 14 January 2027, 10:00, Room 7 (was: Room 5)');
  save('update #1\nwhere: at Maria, 0712 345 678');
  save('fix #1\nwhere: Room 8');
  assert.equal(news(), '- Atlas: meeting (changed): Thursday, 14 January 2027, 10:00, Room 8');
  save('update #1\nwhere: at Maria, 0712 345 678');
  undo();
  assert.equal(news(), '- Atlas: meeting (changed): Thursday, 14 January 2027, 10:00, Room 8');
  save('add wifi\ntext: Ask at the desk.\nwhere: Floor 1');
  save('update #2\nwhere: Floor 5');
  assert.equal(news(), '- Wifi (changed): Ask at the desk.'); // the line shows no place without a time
});

test('changes: what an admin wrote cannot inject formatting', (t) => {
  const { kb, opts, save, full } = setup(t);
  save('add *atlas*/info\nwhen: 24.12\ntext: *important* _now_\nwhere: `Hall`\n\nalias atlas\nto: *HQ*');
  const bare = (text) => text.replaceAll('+ana', '');
  assert.doesNotMatch(bare(full(1)), /[*_`](?!\u200b)/);
  assert.doesNotMatch(bare(savesText(savesOf(kb.batchesSince(0), kb), kb, opts)), /[*_`](?!\u200b)/);
});
