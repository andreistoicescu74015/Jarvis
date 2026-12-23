import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { answer } from '../src/kb/answer.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-12-18'; // a Friday, in week 11; the break is 21.12 - 03.01

const BASE = `add atlas/review
when: week 13-14
where: main office
points: 10
text: Teams of two at most.

add atlas/meeting
when: every thu 10:00-12:00
where: B30

add atlas/invoice
kind: deadline
when: 19.11 23:59

add orion/report-2
when: 20.11 14:00
where: Room 2

add orion/report-3
when: week 13-14
certainty: tentative

add delta/training
when: 12.01 12:00 (101, 103)
when: 12.01 13:30 (102)

add delta/plan
kind: deadline
when: 17.01 23:59

add la/parking
text: The garage closes at night.

add files
url: Shared files = https://example.org/shared_files

add atlas/workshop
for: 102/1
text: Bring a laptop.
until: 10.01

add sigma/sedinta
when: 21.01 09:00

alias atlas
to: new office`;

function setup(text = BASE) {
  const { kb } = createStore();
  const breaks = [{ from: '2026-12-21', to: '2027-01-03' }];
  kb.batch({ by: 'a', chatId: 'a', source: '' }, (tx) => tx.setCalendar({ weeks: buildWeeks('2026-10-05', 14, breaks), breaks }));
  const editor = createEditor(kb, { isAdmin: () => true, today: () => TODAY });
  const save = (t) => {
    assert.equal(editor.propose({ by: 'a', chatId: 'a' }, t).problems, undefined);
    editor.confirm({ by: 'a', chatId: 'a' });
  };
  save(text);
  const ask = (q, today = TODAY) => {
    const out = answer(q, kb, { today });
    return out === undefined ? undefined : toPlain(out);
  };
  /** The titles of the entries in an answer. */
  const titles = (q, today) => (ask(q, today) ?? '').split('\n\n').map((part) => part.split('\n')[0]).filter(Boolean);
  return { kb, save, ask, titles };
}

test('answer: one subject and one kind of thing, in the words people use', () => {
  const { ask, titles } = setup();
  for (const q of ['when is the atlas review', 'When is the review for the new office?', 'review Atlas', 'ATLAS REVIEWS???']) {
    assert.deepEqual(titles(q), ['Atlas: review'], q);
  }
  const out = ask('when is the atlas review');
  assert.match(out, /When: weeks 13-14 \(11-24 January 2027\)/);
  assert.match(out, /Where: main office/);
  assert.match(out, /Points: 10/);
  assert.match(out, /saved on /);
  assert.match(ask('where is the atlas meeting'), /every Thursday, 10:00-12:00\nWhere: B30/);
});

test('answer: Romanian endings and missing diacritics do not matter', () => {
  const { titles } = setup();
  for (const q of ['când e ședința la sigma?', 'cand e sedinta sigma', 'ședințele de la sigma']) assert.deepEqual(titles(q), ['Sigma: ședință'], q);
});

test('answer: the same question in two languages gets the same facts in each', () => {
  const { ask } = setup();
  assert.equal(
    ask('when and where is the atlas review?').replace(/ on \d.*/, ''),
    'Atlas: review\nWhen: weeks 13-14 (11-24 January 2027)\nWhere: main office\nPoints: 10\nTeams of two at most.\nsaved',
  );
  assert.equal(
    ask('când și unde e review la atlas?').replace(/ pe \d.*/, ''),
    'Atlas: review\nCând: săptămânile 13-14 (11-24 ianuarie 2027)\nUnde: main office\nPunctaj: 10\nTeams of two at most.\nsalvat',
  );
  assert.match(ask('cand e delta training pentru 102'), /marți, 12 ianuarie 2027, ora 13:30 \(grupa 102\)/);
  assert.match(ask('when is the delta training for 102'), /Tuesday, 12 January 2027, 13:30 \(group 102\)/);
});

test('answer: "report 2" is one report, "reports" are all of them, and past ones only show when nothing else is left', () => {
  const { titles, ask } = setup();
  assert.deepEqual(titles('when was the orion report 2'), ['Orion: report 2 (past)']);
  assert.deepEqual(titles('orion reports'), ['Orion: report 3']);
  assert.match(ask('when is the orion report 3'), /not confirmed, saved/);
});

test('answer: says what it does not know before showing what is close', () => {
  const { ask } = setup();
  assert.match(ask('when is the orion exam'), /^Nothing is saved about exam\. What I know about Orion:\n\nOrion: report 3/);
  assert.match(ask('cand e orion report 5'), /^Nu am nimic salvat despre report 5\. Ce știu despre Orion:/);
});

test('answer: a group sees its own times and what is meant for it', () => {
  const { ask, titles } = setup();
  const out = ask('when is the delta training for group 102');
  assert.match(out, /13:30/);
  assert.doesNotMatch(out, /12:00/);
  assert.match(ask('delta training 101/2'), /12:00/); // a part of a group has the times of the group
  assert.deepEqual(titles('atlas workshop 102/1'), ['Atlas: workshop']);
  assert.deepEqual(titles('atlas workshop 102'), ['Atlas: workshop']); // and the group has to know about its parts
  assert.ok(!titles('atlas workshop 101').includes('Atlas: workshop'));
});

test('answer: a day or a week, by name and by number, in Romanian and in English', () => {
  const { ask, titles } = setup();
  for (const q of ['what is on in week 13', 'ce avem in saptamana 13']) {
    assert.deepEqual(titles(q).sort(), ['Atlas: meeting', 'Atlas: review', 'Delta: plan', 'Delta: training', 'Orion: report 3'], q);
  }
  assert.equal(ask('what is tomorrow'), 'Nothing is saved for 19 December.');
  assert.equal(ask('ce e maine'), 'Nu am nimic salvat pentru 19 decembrie.');
  assert.deepEqual(titles('anything tomorrow?', '2027-01-11'), ['Delta: training', 'Atlas: review', 'Orion: report 3']); // what has an hour comes first
  for (const q of ['what is on thursday', 'ce e joi']) assert.deepEqual(titles(q, '2027-01-11').sort(), ['Atlas: meeting', 'Atlas: review', 'Orion: report 3'], q);
  assert.match(ask('atlas thursday'), /^Nothing is saved about Atlas for 24 December\. What I know about Atlas:\n\nAtlas: meeting/); // no meeting in the break
  assert.equal(ask('next week'), 'Nothing is saved for 21-27 December.');
  assert.equal(ask('saptamana viitoare'), 'Nu am nimic salvat pentru 21-27 decembrie.');
});

test('answer: deadlines, links and free text', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('what deadlines are there'), ['Delta: plan']);
  assert.match(ask('what deadlines are there'), /\nDue: Sunday, 17 January 2027, 23:59\n/);
  assert.match(ask('ce termene sunt'), /\nTermen: duminică, 17 ianuarie 2027, ora 23:59\n/);
  assert.match(ask('where are the shared files?'), /Shared files: https:\/\/example\.org\/shared_files\n/);
  assert.deepEqual(titles('what is in B30'), ['Atlas: meeting']);
});

test('answer: a name that is also a word counts only in capitals', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('is there parking in LA?'), ['LA: parking']);
  assert.equal(ask('merg la munte'), undefined);
  assert.equal(ask('LAMA'), undefined);
});

test('answer: nothing known, nothing said', () => {
  const { ask } = setup();
  for (const q of ['hello', 'salut', 'what time is it', 'cat e ceasul', '???', '']) assert.equal(ask(q), undefined, q);
});

test('answer: a cancelled entry is shown as cancelled, a retired or expired one is not shown', () => {
  const { ask, save, titles } = setup();
  save('cancel delta/training\nnote: Moved to spring.');
  assert.match(ask('when is the delta training'), /^Delta: training - CANCELLED\n[\s\S]*Moved to spring\./);
  save('retire delta/training');
  assert.deepEqual(titles('delta'), ['Delta: plan']);
  assert.equal(titles('atlas workshop 102/1', '2027-01-10').includes('Atlas: workshop'), true); // its `until` is the last day
  assert.equal(titles('atlas workshop 102/1', '2027-01-11').includes('Atlas: workshop'), false);
});

test('answer: a subject with nothing of its own shows what it is linked to', () => {
  const { save, titles } = setup('add calendar\nurl: https://example.org/calendar\n\nadd program\ntext: x\n\nlink program\nto: calendar');
  assert.deepEqual(titles('program'), ['Program']);
  save('retire program');
  assert.deepEqual(titles('program'), ['Calendar']);
});

test('answer: a thing saved without a subject is one of its kind, and hides none of the others', () => {
  const { save, titles } = setup('add atlas/meeting\nwhen: 23.12 10:00\n\nadd orion/meeting 2\nwhen: 14.01 10:00\n\nadd ședință\nwhen: 21.12 18:00\n\nadd delta/lansare\nwhen: 09.02 11:00\n\nadd lansare\nwhen: 10.02 11:00\n\nadd standup\nwhen: 05.01 09:00\n\nadd nova/standup\nwhen: 06.01 09:00');
  assert.deepEqual(titles('when is the meeting?'), ['Ședință', 'Atlas: meeting', 'Orion: meeting 2']);
  assert.deepEqual(titles('ce ședință e miercuri?'), ['Atlas: meeting']);
  assert.deepEqual(titles('when is meeting 2?'), ['Orion: meeting 2']);
  assert.deepEqual(titles('when is the standup?'), ['Standup', 'Nova: standup']);
  for (const question of ['când se lansează?', 'when do we launch?']) assert.deepEqual(titles(question), ['Delta: lansare', 'Lansare'], question);
  assert.deepEqual(titles('when is the atlas meeting?'), ['Atlas: meeting']);
  assert.deepEqual(titles('when is the delta standup?'), ['Standup', 'Delta: lansare']); // it can be that of Delta
  assert.deepEqual(titles('when can we launch atlas?'), ['Atlas: meeting', 'Lansare']);
  save('retire sedinta');
  assert.deepEqual(titles('când e ședința?'), ['Atlas: meeting', 'Orion: meeting 2']);
  // A subject stays one when its last entry is gone.
  const gone = setup('add programare/laborator\nwhen: 12.01 10:00\n\nadd secretariat/programare\ntext: x\n\nadd algebra/examen\nwhen: 14.01 11:00');
  gone.save('retire programare/laborator');
  assert.equal(gone.ask('când e examenul la programare?'), 'Nu am nimic salvat despre examen.');
  assert.equal(gone.ask('programare'), 'Nu am nimic salvat despre Programare.');
  // The name of a thing can have that of a subject in it.
  const long = setup('add exam/rules\ntext: x\n\nadd exam session\nwhen: 18.01 - 05.02\n\nadd master/exam session\nwhen: 25.01 - 12.02');
  assert.deepEqual(long.titles('when is the exam session?'), ['Exam session', 'Master: exam session']);
});

test('answer: many results are cut, with short texts; a single one is shown whole', () => {
  const long = 'word '.repeat(80).trim();
  const { ask, titles } = setup(Array.from({ length: 7 }, (_, n) => `add s${n}/report\nwhen: 12.01\ntext: ${long}`).join('\n\n'));
  const out = ask('what are the reports');
  assert.equal(titles('what are the reports').length, 6); // five, and the line that says so
  assert.match(out, /These are 5 of 7/);
  assert.match(out, /word \[\.\.\.\]/);
  assert.ok(ask('report s3').includes(long));
});

test('answer: what an admin wrote cannot inject formatting', () => {
  const { kb } = setup('add atlas/info\ntext: *important* _now_');
  assert.match(answer('atlas', kb, { today: TODAY }), /\*\u200bimportant\*\u200b/);
});
