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
  /** The titles of the entries in an answer, without the days it is for. */
  const titles = (q, today) => (ask(q, today) ?? '').split('\n\n').map((part) => part.split('\n')[0]).filter((line) => line && !/^(?:For|Pentru) .*:$/.test(line));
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
  assert.match(out, /updated on /);
  assert.match(ask('where is the atlas meeting'), /every Thursday, 10:00-12:00, next on 7 January 2027\nWhere: B30/);
});

test('answer: Romanian endings and missing diacritics do not matter', () => {
  const { titles } = setup();
  for (const q of ['când e ședința la sigma?', 'cand e sedinta sigma', 'ședințele de la sigma']) assert.deepEqual(titles(q), ['Sigma: ședință'], q);
});

test('answer: the same question in two languages gets the same facts in each', () => {
  const { ask } = setup();
  assert.equal(
    ask('when and where is the atlas review?').replace(/ on \d.*/, ''),
    'Atlas: review\nWhen: weeks 13-14 (11-24 January 2027)\nWhere: main office\nPoints: 10\nTeams of two at most.\nupdated',
  );
  assert.equal(
    ask('când și unde e review la atlas?').replace(/ pe \d.*/, ''),
    'Atlas: review\nCând: săptămânile 13-14 (11-24 ianuarie 2027)\nUnde: main office\nPunctaj: 10\nTeams of two at most.\nactualizat',
  );
  assert.match(ask('cand e delta training pentru 102'), /marți, 12 ianuarie 2027, ora 13:30 \(grupa 102\)/);
  assert.match(ask('when is the delta training for 102'), /Tuesday, 12 January 2027, 13:30 \(group 102\)/);
});

test('answer: "report 2" is one report, "reports" are all of them, and past ones only show when nothing else is left', () => {
  const { titles, ask } = setup();
  assert.deepEqual(titles('when was the orion report 2'), ['Orion: report 2 (past)']);
  assert.deepEqual(titles('orion reports'), ['Orion: report 3 - NOT CONFIRMED']);
  assert.match(ask('când e orion report 3?'), /^Orion: report 3 - NECONFIRMAT\nCând: /);
});

test('answer: says what it does not know before showing what is close', () => {
  const { ask } = setup();
  assert.match(ask('when is the orion exam'), /^Nothing is saved about exam\. What I know about Orion:\n\nOrion: report 3 - NOT CONFIRMED\n/);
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
  for (const [q, state] of [['what is on in week 13', 'NOT CONFIRMED'], ['ce avem in saptamana 13', 'NECONFIRMAT']]) {
    assert.deepEqual(titles(q).sort(), ['Atlas: meeting', 'Atlas: review', 'Delta: plan', 'Delta: training', `Orion: report 3 - ${state}`], q);
  }
  assert.equal(ask('what is tomorrow'), 'Nothing is saved for 19 December.');
  assert.equal(ask('ce e maine'), 'Nu am nimic salvat pentru 19 decembrie.');
  assert.deepEqual(titles('anything tomorrow?', '2027-01-11'), ['Delta: training', 'Atlas: review', 'Orion: report 3 - NOT CONFIRMED']); // what has an hour comes first
  for (const [q, state] of [['what is on thursday', 'NOT CONFIRMED'], ['ce e joi', 'NECONFIRMAT']]) assert.deepEqual(titles(q, '2027-01-11').sort(), ['Atlas: meeting', 'Atlas: review', `Orion: report 3 - ${state}`], q);
  assert.match(ask('atlas thursday'), /^Nothing is saved about Atlas for 24 December\. There is a break, 21 December - 3 January 2027\. What I know about Atlas:\n\nAtlas: meeting/); // no meeting in the break
  assert.equal(ask('next week'), 'Nothing is saved for 21-27 December. There is a break, 21 December - 3 January 2027.');
  assert.equal(ask('saptamana viitoare'), 'Nu am nimic salvat pentru 21-27 decembrie. Este pauză, 21 decembrie - 3 ianuarie 2027.');
});

test('answer: a question about days begins with the days it was read to be about', () => {
  const { ask, save } = setup();
  save('add atlas/party\nwhen: 30.12 18:00');
  const first = (question, today) => ask(question, today).split('\n')[0];
  for (const [today, questions] of Object.entries({
    '2027-01-11': {
      'what is on tomorrow?': 'For Tuesday, 12 January:',
      'ce avem mâine?': 'Pentru marți, 12 ianuarie:',
      'what is there for 102 tomorrow?': 'For Tuesday, 12 January:',
      'what is on next week?': 'For 18-24 January:',
      'what is due by Sunday?': 'For 11-17 January:',
    },
    [TODAY]: {
      'what is on in week 13?': 'For week 13 (11-17 January 2027):',
      'ce avem în săptămâna 13?': 'Pentru săptămâna 13 (11-17 ianuarie 2027):',
      'ce avem în ianuarie?': 'Pentru 1-31 ianuarie 2027:',
      'which events are there in January?': 'For 1-31 January 2027:',
      'ce termene sunt în ianuarie?': 'Pentru 1-31 ianuarie 2027:',
      'ce avem pe 21?': 'Pentru joi, 21 ianuarie 2027:', // nothing on the 21st of this month
      'what is on on Thursdays?': 'Every Thursday:',
      'ce avem joia?': 'În fiecare joi:',
    },
    '2026-12-22': { // in the break, which hides what is every week
      'what is on next week?': 'There is a break, 21 December - 3 January 2027. For 28 December - 3 January 2027:',
      'ce avem săptămâna viitoare?': 'Este pauză, 21 decembrie - 3 ianuarie 2027. Pentru 28 decembrie - 3 ianuarie 2027:',
    },
  })) for (const [question, days] of Object.entries(questions)) assert.equal(first(question, today), days, question);
  // Not when a name, a kind, a place or a word of an entry chose them too, when no time was asked, or with nothing to show.
  for (const [question, title] of Object.entries({
    'what does atlas have in January?': 'Atlas: meeting',
    'when is the training in January?': 'Delta: training',
    'what is in the main office in January?': 'Atlas: review',
    'what is in B30 in January?': 'Atlas: meeting',
    'when do we meet in January?': 'Atlas: meeting',
    'what deadlines are there?': 'Delta: plan',
    'what is on in week 40?': 'Nothing is saved for week 40.',
  })) assert.equal(first(question), title, question);
});

test('answer: "this Thursday" in Romanian is one day, and "on Thursdays" all of them', () => {
  const { ask } = setup();
  assert.equal(ask('ce avem joia asta?'), 'Nu am nimic salvat pentru 24 decembrie. Este pauză, 21 decembrie - 3 ianuarie 2027.');
  assert.match(ask('ce avem joia viitoare?', '2027-01-11'), /^Pentru joi, 14 ianuarie:\n\nAtlas: meeting\n/);
  assert.match(ask('ce avem joia?'), /^În fiecare joi:\n\nAtlas: meeting\n/);
  // Only something on the next one was found, and not every week.
  assert.match(ask('ce avem martea?', '2027-01-11'), /^Pentru marți, 12 ianuarie:\n\nDelta: training\n/);
});

test('answer: a break is named when its days are asked about', () => {
  const { ask, save } = setup();
  const [en, ro] = ['There is a break, 21 December - 3 January 2027.', 'Este pauză, 21 decembrie - 3 ianuarie 2027.'];
  assert.equal(ask('what is on on 21 December?'), `Nothing is saved for 21 December. ${en}`);
  assert.equal(ask('ce avem pe 3 ianuarie?'), `Nu am nimic salvat pentru 3 ianuarie 2027. ${ro}`);
  assert.equal(ask('ce avem pe 2-4 ianuarie?'), `Nu am nimic salvat pentru 2-4 ianuarie 2027. ${ro}`);
  assert.equal(ask('what is on this weekend for 101?', '2026-12-31'), `Nothing is saved for group 101 on 2-3 January 2027. ${en}`);
  assert.equal(ask('ce are grupa 101 pe 2-4 ianuarie?'), `Nu am nimic salvat pentru grupa 101 pe 2-4 ianuarie 2027. ${ro}`);
  assert.equal(ask('what does group 101 have in week 40?'), 'Nothing is saved for group 101 in week 40.');
  assert.equal(ask('e ședință pe 28 decembrie?'), `Nu am nimic salvat despre ședință pentru 28 decembrie. ${ro}`);
  // What is due does not wait for the end of a break, and the other days have none.
  assert.equal(ask('what deadlines are there next week?'), 'Nothing is saved about deadlines for 21-27 December.');
  assert.equal(ask('ce avem de predat până pe 23 decembrie?'), 'Nu am nimic salvat despre termene pentru 18-23 decembrie.');
  assert.equal(ask('what is on on 4 January?'), 'Nothing is saved for 4 January 2027.');
  // It is the reason why nothing of every week is there, so it is also said when something else is.
  save('add atlas/party\nwhen: 21.12 18:00');
  assert.match(ask('what is on on 21 December?'), new RegExp(`^${en} For Monday, 21 December:\n\nAtlas: party\n`));
  assert.match(ask('ce avem pe 21 decembrie?'), new RegExp(`^${ro} Pentru luni, 21 decembrie:\n\nAtlas: party\n`));
  assert.match(ask('when is the atlas party?'), /^Atlas: party\n/);
});

test('answer: a question about the holiday gets the breaks between the numbered weeks', () => {
  const { ask, save, titles } = setup();
  const [en, ro] = ['There is a break, 21 December - 3 January 2027.', 'Este pauză, 21 decembrie - 3 ianuarie 2027.'];
  for (const text of ['when is the holiday?', 'when does the break start?', 'when is the winter break?', 'when are the Christmas holidays?', 'do we have courses in the holidays?']) assert.equal(ask(text), en, text);
  for (const text of ['când e vacanța?', 'când se termină vacanța de iarnă?', 'cât ține pauza?', 'e vacanță în ianuarie?']) assert.equal(ask(text), ro, text);
  // Not one that is over, nor in days that have none, nor at a thing that has a break of its own.
  assert.equal(ask('când e vacanța?', '2027-01-04'), 'Nu am nimic salvat despre vacanță.');
  assert.equal(ask('is there a holiday on 20 January?'), 'Nothing is saved about holiday.');
  for (const text of ['pauza de masă?', 'when is the lunch break?']) assert.doesNotMatch(ask(text) ?? '', /3 (?:ianuarie|January)/, text);
  // "After the holiday" is the week that follows it, and beside the name of a thing it says nothing more about it.
  for (const text of ['ce avem după vacanță?', 'ce avem după vacanța de iarnă?']) assert.match(ask(text), /^Pentru 4-10 ianuarie 2027:\n/, text);
  assert.match(ask('what is on after the winter break?'), /^For 4-10 January 2027:\n/);
  assert.equal(ask('when is the atlas meeting after the holiday?'), ask('when is the atlas meeting?'));
  save('add vacanta-de-primavara\nwhen: 22.03-02.04');
  assert.deepEqual(titles('când e vacanța?'), [ro, 'Vacanță de primavara']);
});

test('answer: what is every week says when it begins again after a break', () => {
  const { ask, save } = setup();
  save('add delta/lab\nwhen: every tue 08:00-10:00 (101)\nwhen: every sat 12:00 (102)\nwhen: 11.02 09:00\n\nadd delta/club\nwhen: every wed 18:00\nuntil: 05.01\n\nadd delta/choir\nwhen: every wed 19:00\n\nadd delta/chess\nwhen: every wed 20:00\nuntil: 06.01');
  save('cancel delta/choir');
  assert.match(ask('when is the atlas meeting?'), /\nWhen: every Thursday, 10:00-12:00, next on 7 January 2027\n/);
  assert.match(ask('când e atlas meeting?'), /\nCând: în fiecare joi, 10:00-12:00, următoarea dată pe 7 ianuarie 2027\n/);
  // Each time has its own, and tomorrow is before the break.
  assert.match(ask('when is the delta lab?'), /\nWhen:\n- every Tuesday, 08:00-10:00 \(group 101\), next on 5 January 2027\n- every Saturday, 12:00 \(group 102\)\n- Thursday, 11 February 2027, 09:00\n/);
  // Not when it is no longer shown by then, when it is cancelled, when a day is asked about, and when no break is near.
  assert.match(ask('when is the delta club?'), /\nWhen: every Wednesday, 18:00\n/);
  assert.match(ask('when is the delta chess?'), /\nWhen: every Wednesday, 20:00, next on 6 January 2027\n/);
  assert.match(ask('when is the delta choir?'), /^Delta: choir - CANCELLED\nWhen: every Wednesday, 19:00\n/);
  assert.match(ask('atlas on 7 January'), /\nWhen: every Thursday, 10:00-12:00\n/);
  assert.match(ask('atlas thursday'), /^Nothing is saved about Atlas for 24 December\.[\s\S]+\nWhen: every Thursday, 10:00-12:00, next on 7 January 2027\n/); // the day that was asked about has none
  assert.match(ask('atlas meeting', '2026-12-17'), /\nWhen: every Thursday, 10:00-12:00\n/); // that day itself
  assert.match(ask('atlas meeting', '2027-01-01'), /\nWhen: every Thursday, 10:00-12:00\n/);
  // Its note can leave out just that day, or say when it begins.
  save('update atlas/meeting\nnote: not on 7 January');
  assert.match(ask('when is the next atlas meeting?'), /\nWhen: every Thursday, 10:00-12:00\n/);
});

test('answer: a timetable is what takes place every week, from Monday on and by the hour', () => {
  const { ask, titles, save } = setup('add algebra/curs\nwhen: every fri 08:00\n\nadd fizica/curs\nwhen: every mon 12:00 (102)\nwhen: every mon 08:00 (101)\n\nadd cor\nwhen: every mon 10:00\nwhen: 13.01 18:00\nwhere: Sala 2\n\nadd algebra/examen\nwhen: 25.01 09:00');
  for (const [question, want] of Object.entries({
    'what is the timetable?': ['Every week:', 'Fizica: curs', 'Cor', 'Algebra: curs'],
    'what is the weekly schedule?': ['Every week:', 'Fizica: curs', 'Cor', 'Algebra: curs'],
    'timetable for 102': ['Every week:', 'Cor', 'Fizica: curs', 'Algebra: curs'], // which has the course at 12
    orar: ['În fiecare săptămână:', 'Fizica: curs', 'Cor', 'Algebra: curs'],
    'care e orarul facultății?': ['În fiecare săptămână:', 'Fizica: curs', 'Cor', 'Algebra: curs'],
    'orarul școlar complet': ['În fiecare săptămână:', 'Fizica: curs', 'Cor', 'Algebra: curs'],
    'orarul la algebra': ['În fiecare săptămână:', 'Algebra: curs'],
    'orarul pentru sala 2': ['În fiecare săptămână:', 'Cor'],
    'orarul cursurilor': ['În fiecare săptămână:', 'Fizica: curs', 'Algebra: curs'],
    // Not for a word that can also be about opening hours, for a thing that is not saved, or for what is not every week.
    'what is the schedule?': ['Nothing is saved about schedule.'],
    'care e programul?': ['Nu am nimic salvat despre program.'],
    'the bus timetable': ['Nothing is saved about timetable.'],
    'timetable of the canteen': ['Nothing is saved about timetable.'],
    'orarul la chimie': ['Nu am nimic salvat despre orar.'],
    'orarul examenelor': ['Algebra: examen'],
  })) assert.deepEqual(titles(question), want, question);
  assert.doesNotMatch(ask('orar'), /18:00/); // that time is not every week
  // With a day it is about that day.
  assert.match(ask('care e orarul de luni?', '2027-01-08'), /^Pentru luni, 11 ianuarie:\n\nFizica: curs\n/);
  assert.deepEqual(titles('care e orarul de luni?', '2027-01-08'), ['Fizica: curs', 'Cor']);
  assert.equal(ask('timetable for tomorrow', '2027-01-08'), 'Nothing is saved for 9 January.');
  // What is saved under that name is the answer, and with nothing that is every week there is none.
  save('add algebra/program\ntext: Zilnic.');
  assert.deepEqual(titles('orarul la algebra'), ['Algebra: program']);
  assert.deepEqual(titles('orarul la fizica'), ['În fiecare săptămână:', 'Fizica: curs']);
  assert.equal(titles('orar').length, 4);
  save('add facultate/orar\nurl: https://example.org/orar');
  assert.deepEqual(titles('orar'), ['Facultate: orar', 'Algebra: program']);
  for (const name of ['orar', 'program']) assert.deepEqual(setup(`add ${name}\ntext: x\n\nadd algebra/curs\nwhen: every fri 08:00`).titles('orar').map((title) => title.toLowerCase()), [name]);
  assert.equal(setup('add atlas/meeting\nwhen: 12.01 10:00').ask('orar'), 'Nu am nimic salvat despre orar.');
});

test('answer: homework that is not saved leads to the deadlines, when there are any ahead', () => {
  const { ask, titles, save } = setup();
  const [en, ro] = ['jarvis what deadlines are there? shows the deadlines.', 'jarvis ce termene sunt? arată termenele.'];
  assert.equal(ask('what homework is there?'), `Nothing is saved about homework. ${en}`);
  assert.equal(ask('any assignments?'), `Nothing is saved about assignment. ${en}`);
  assert.equal(ask('ce teme avem?'), `Nu am nimic salvat despre temă. ${ro}`);
  assert.equal(ask('ce teme avem?', '2027-01-18'), 'Nu am nimic salvat despre temă.'); // the last one was on 17 January
  assert.equal(ask('any exams?'), 'Nothing is saved about exam.');
  save('cancel delta/plan');
  assert.equal(ask('what homework is there?'), 'Nothing is saved about homework.');
  save('add delta/report\nkind: deadline\nwhen: 20.01\n\nadd delta/homework\nkind: deadline\nwhen: 21.01');
  for (const question of ['what homework is there?', 'ce teme avem?']) assert.deepEqual(titles(question), ['Delta: homework'], question);
});

test('answer: how certain an entry is, when that is asked', () => {
  const { ask, save } = setup();
  const last = (question) => ask(question).split('\n').at(-1).replace(/ \d.*/, '');
  for (const [question, line] of Object.entries({
    'is the atlas review confirmed?': 'confirmed, updated on',
    'are you sure about the atlas review?': 'confirmed, updated on',
    'e sigur review la atlas?': 'confirmat, actualizat pe',
    'e sigură ședința sigma?': 'confirmat, actualizat pe',
    // Nobody has to ask about what is not: that is beside its name.
    'is the orion report 3 certain?': 'updated on',
    'orion report 3 e confirmat?': 'actualizat pe',
    'e confirmată orion report 3?': 'actualizat pe',
    'when is the atlas review?': 'updated on',
    'cand e review la atlas?': 'actualizat pe',
    'when is the orion report 3?': 'updated on',
  })) assert.equal(last(question), line, question);
  for (const text of ['is the orion report 3 certain?', 'when is the orion report 3?']) assert.match(ask(text), /^Orion: report 3 - NOT CONFIRMED\n/, text);
  for (const text of ['orion report 3 e confirmat?', 'când e orion report 3?']) assert.match(ask(text), /^Orion: report 3 - NECONFIRMAT\n/, text);
  // Each entry says it, and the word is not taken for a thing that could be saved.
  assert.equal(ask('is anything confirmed for 21 January?').match(/\nconfirmed, updated on /g).length, 3);
  assert.match(ask('ce e sigur pe 21 ianuarie?'), /^Pentru joi, 21 ianuarie 2027:\n\nSigma: ședință\nCând: .*\nconfirmat, actualizat pe /);
  save('cancel orion/report-3');
  assert.match(ask('is the orion report 3 confirmed?'), /^Orion: report 3 - CANCELLED\nWhen: .*\nupdated on /);
});

test('answer: what is not confirmed, when nothing is named', () => {
  const { ask, save, titles } = setup();
  save('add orion/budget\nwhen: 5.01\ncertainty: tentative\n\nadd orion/trip\nwhen: 6.01\ncertainty: tentative\n\nadd orion/old\nwhen: 1.12\ncertainty: tentative');
  save('cancel orion/trip');
  for (const text of ['ce nu e confirmat?', 'ce nu e încă sigur?', 'e ceva neconfirmat?']) assert.deepEqual(titles(text), ['Orion: budget - NECONFIRMAT', 'Orion: report 3 - NECONFIRMAT'], text);
  for (const text of ['what is not confirmed yet?', 'is anything still uncertain?']) assert.deepEqual(titles(text), ['Orion: budget - NOT CONFIRMED', 'Orion: report 3 - NOT CONFIRMED'], text);
  assert.match(ask('is the orion budget not confirmed?'), /^Orion: budget - NOT CONFIRMED\n/);
  save('update orion/budget\ncertainty: confirmed\n\nupdate orion/report-3\ncertainty: confirmed');
  assert.equal(ask('what is not confirmed yet?'), 'Nothing that is saved is marked as not confirmed.');
  assert.equal(ask('ce nu e confirmat?'), 'Nimic din ce e salvat nu e trecut ca neconfirmat.');
  for (const text of ['what does not confirmed mean?', 'what does "confirmed" mean?']) assert.match(ask(text), /^Confirmed means that it is settled\. Not confirmed means [^\n]+$/, text);
  assert.match(ask('ce înseamnă neconfirmat?'), /^Confirmat înseamnă că e stabilit\. Neconfirmat înseamnă [^\n]+$/);
});

test('answer: a place that is asked for and not saved is said to be missing', () => {
  const { ask, titles } = setup();
  for (const question of ['where is the orion report 3?', 'what room is the orion report 3 in?', 'which room is orion report 3 in?']) assert.match(ask(question), /^The place is not saved\. What I know about Orion:\n\nOrion: report 3 - NOT CONFIRMED\n/, question);
  for (const question of ['unde e orion report 3?', 'în ce sală e orion report 3?', 'ce sală are orion report 3?']) assert.match(ask(question), /^Locul nu e salvat\. Ce știu despre Orion:\n\nOrion: report 3 - NECONFIRMAT\n/, question);
  // A text or a link can say where, and without a question about the place nothing is missing.
  for (const [question, title] of Object.entries({
    'where is the atlas review?': 'Atlas: review',
    'where do I park in LA?': 'LA: parking',
    'where are the shared files?': 'Files',
    'when is the orion report 3?': 'Orion: report 3 - NOT CONFIRMED',
  })) assert.equal(titles(question)[0], title, question);
  assert.equal(ask('unde e nunta?'), undefined);
});

test('answer: the groups of an entry are said to be groups', () => {
  const { ask } = setup('add algebra/exam\nwhen: 25.01 09:00\nfor: 101, 102\n\nadd fizica/exam\nwhen: 27.01 09:00\nfor: 101');
  assert.match(ask('when is the algebra exam?'), /\nFor: groups 101, 102\n/);
  assert.match(ask('când e exam la algebra?'), /\nPentru: grupele 101, 102\n/);
  assert.match(ask('when is the fizica exam?'), /\nFor: group 101\n/);
  assert.match(ask('când e exam la fizica?'), /\nPentru: grupa 101\n/);
});

test('answer: deadlines, links and free text', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('what deadlines are there'), ['Delta: plan']);
  assert.deepEqual(titles('when is the delta training due?'), ['Delta: training']); // which is no deadline, but was named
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
  assert.match(out, /\n\nThese are 5 of 7\. The others: S5: report, S6: report\. Ask about one of them\.$/);
  assert.match(ask('ce reports sunt'), /\n\nAcestea sunt 5 din 7\. Celelalte: S5: report, S6: report\. Întreabă despre unul din ele\.$/);
  assert.doesNotMatch(ask('when is report s0? when is report s1? what are the reports?'), /These are/); // the other two stand before them
  assert.match(out, /word \[\.\.\.\]/);
  assert.ok(ask('report s3').includes(long));
});

test('answer: what does not fit under a name is named, so that it can be asked about', () => {
  const notes = (n) => setup(Array.from({ length: n }, (_, at) => `add beta/note ${at + 1}\ntext: x`).join('\n\n'));
  const lastLine = (n, question) => notes(n).ask(question).split('\n').at(-1);
  const seven = notes(7);
  assert.match(seven.ask('ce știi despre Beta?'), /\n\nAcestea sunt 5 din 7\. Celelalte: Beta: note 6, Beta: note 7\. Întreabă despre unul din ele\.$/);
  for (const name of ['Beta: note 6', 'Beta: note 7']) assert.deepEqual(seven.titles(name), [name]);
  assert.equal(lastLine(6, 'what do you know about Beta?'), 'These are 5 of 6. The other is Beta: note 6. Ask about it too.');
  assert.equal(lastLine(6, 'ce știi despre Beta?'), 'Acestea sunt 5 din 6. Mai este Beta: note 6. Întreabă și despre asta.');
  const ten = Array.from({ length: 10 }, (_, at) => `Beta: note ${at + 6}`).join(', ');
  assert.equal(lastLine(15, 'what do you know about Beta?'), `These are 5 of 15. The others: ${ten}. Ask about one of them.`);
  assert.equal(lastLine(17, 'what do you know about Beta?'), `These are 5 of 17. The others: ${ten} and 2 more. Ask about one of them.`);
  assert.equal(lastLine(17, 'ce știi despre Beta?'), `Acestea sunt 5 din 17. Celelalte: ${ten} și încă 2. Întreabă despre unul din ele.`);
});

test('answer: when not all fit, what takes place once is kept before what is every week', () => {
  const weekly = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => `add c1/${day}\nwhen: every ${day} 08:00\n\nadd c2/${day}\nwhen: every ${day} 10:00`);
  const { ask, titles } = setup([...weekly, 'add c1/exam\nwhen: 28.01 09:00', 'add c2/exam\nwhen: 19.01 09:00'].join('\n\n'));
  // They are still shown in the order of the days.
  const january = ['C1: mon', 'C2: mon', 'C1: tue', 'C2: tue', 'C1: wed', 'C2: wed', 'C1: thu', 'C2: thu', 'C2: exam', 'C1: exam'];
  assert.deepEqual(titles('what is on in January?'), [...january, 'These are 10 of 14. To see the others, ask about fewer days, such as jarvis what is on 1-7 January?, or about one thing.']);
  assert.deepEqual(titles('ce avem în ianuarie?'), [...january, 'Acestea sunt 10 din 14. Ca să vezi restul, întreabă despre mai puține zile, de exemplu jarvis ce avem pe 1-7 ianuarie?, sau despre un singur lucru.']);
  assert.deepEqual(titles('what do you know about c1?'), ['C1: fri', 'C1: sat', 'C1: mon', 'C1: tue', 'C1: exam', 'These are 5 of 7. The others: C1: wed, C1: thu. Ask about one of them.']); // today is a Friday
  assert.deepEqual(titles('what does c1 have in January?'), ['C1: mon', 'C1: tue', 'C1: wed', 'C1: thu', 'C1: fri', 'C1: sat', 'C1: exam']); // all of them
  assert.match(ask('what is the timetable?'), /^Every week:\n\nC1: mon\n[\s\S]*\n\nThese are 10 of 12\. To see the others, ask about fewer days, such as jarvis what is on every Saturday\?, or about one thing\.$/);
  assert.match(ask('orar'), /\n\nAcestea sunt 10 din 12\. Ca să vezi restul, întreabă despre mai puține zile, de exemplu jarvis ce avem în fiecare sâmbătă\?, sau despre un singur lucru\.$/);
  const ofGroup = setup(weekly.join('\n\n').replaceAll(':00', ':00 (101)'));
  assert.match(ofGroup.ask('timetable for 101'), /, such as jarvis what is on every Saturday for group 101\?, or about one thing\.$/);
  assert.deepEqual(ofGroup.titles('what is on every Saturday for group 101?'), ['Every Saturday:', 'C1: sat', 'C2: sat']);
  for (const text of ['what is on every Friday?', 'what is on on Fridays?', 'what is on every Friday for group 101?']) assert.deepEqual(titles(text), ['Every Friday:', 'C1: fri', 'C2: fri'], text);
  for (const text of ['ce avem în fiecare vineri?', 'ce avem vinerea?']) assert.deepEqual(titles(text), ['În fiecare vineri:', 'C1: fri', 'C2: fri'], text);
});

test('answer: what is meant for the group comes before what is for everybody, when not all fits', () => {
  const { titles } = setup(`${Array.from({ length: 6 }, (_, n) => `add plan-${n + 1}\nwhen: ${n + 5}.01`).join('\n\n')}\n\nadd delta/lab\nwhen: every thu 12:00 (101)\nwhen: every fri 12:00 (102)\n\nadd delta/exam\nwhen: 28.01\nfor: 101`);
  assert.deepEqual(titles('grupa 101').slice(0, 5), ['Plan 1', 'Plan 2', 'Plan 3', 'Delta: lab', 'Delta: exam']);
  assert.deepEqual(titles('group 102').slice(0, 5), ['Delta: lab', 'Plan 1', 'Plan 2', 'Plan 3', 'Plan 4']);
});

test('answer: what an admin wrote cannot inject formatting', () => {
  const { kb } = setup('add atlas/info\ntext: *important* _now_');
  assert.match(answer('atlas', kb, { today: TODAY }), /\*\u200bimportant\*\u200b/);
});

test('answer: a numbered week by itself is told by its days, and all of them by where they start', () => {
  const { ask } = setup();
  for (const text of ['when is week 13?', 'what does week 13 mean?', 'what is week 13?']) assert.equal(ask(text), 'Week 13 (11-17 January 2027). jarvis what is on in week 13? shows what it has.', text);
  for (const text of ['când e săptămâna 13?', 'ce înseamnă săptămâna 13?', 'când începe săpt 13']) assert.equal(ask(text), 'Săptămâna 13 (11-17 ianuarie 2027). jarvis ce avem în săptămâna 13? arată ce are.', text);
  assert.equal(ask('when is week 40?'), 'Nothing is saved for week 40.');
  for (const text of ['how are the weeks numbered?', 'which weeks are there?']) assert.equal(ask(text), 'Week 1 starts on 5 October, week 14 on 18 January 2027; breaks: 21 December - 3 January 2027.', text);
  for (const text of ['cum sunt numerotate săptămânile?', 'ce săptămâni sunt?']) assert.equal(ask(text), 'Săptămâna 1 începe pe 5 octombrie, săptămâna 14 pe 18 ianuarie 2027; pauze: 21 decembrie - 3 ianuarie 2027.', text);
});

test('answer: what is cancelled, when nothing is named', () => {
  const { ask, save, titles } = setup();
  assert.equal(ask('what is cancelled?'), 'Nothing that is saved is marked as cancelled.');
  save('cancel delta/training');
  for (const text of ['what is cancelled?', 'is anything cancelled in January?']) assert.deepEqual(titles(text), ['Delta: training - CANCELLED'], text);
  for (const text of ['ce s-a anulat?', 'ce e anulat?', 'e ceva anulat în ianuarie?']) assert.deepEqual(titles(text), ['Delta: training - ANULAT'], text);
  assert.equal(ask('what is cancelled in February?'), 'Nothing for 1-28 February 2027 is marked as cancelled.');
  assert.equal(ask('ce e anulat în februarie?'), 'Nimic pentru 1-28 februarie 2027 nu e trecut ca anulat.');
  assert.deepEqual(titles('is the delta training cancelled?'), ['Delta: training - CANCELLED']);
});

test('answer: a day that a note leaves out counts as cancelled, and a break says why nothing is on', () => {
  const { ask, save, titles } = setup();
  assert.equal(ask('is anything cancelled this week?', '2026-12-28'), 'Nothing for 28 December - 3 January 2027 is marked as cancelled. There is a break, 21 December - 3 January 2027.');
  save('update atlas/meeting\nnote: not on 7 January');
  assert.match(ask('is anything cancelled on 7 January?'), /^Nothing for 7 January 2027 is marked as cancelled. Read the notes too: they can say that one day is left out.\n\nAtlas: meeting\nWhen: every Thursday, 10:00-12:00\n/);
  assert.match(ask('ce e anulat pe 7 ianuarie?'), /^Nimic pentru 7 ianuarie 2027 nu e trecut ca anulat. Citește și notele: pot spune că într-o anumită zi nu se ține.\n\nAtlas: meeting\n/);
  assert.equal(ask('is anything cancelled on 8 January?'), 'Nothing for 8 January 2027 is marked as cancelled.');
  save('cancel delta/training');
  assert.deepEqual(titles('what is cancelled?').slice(1), ['Delta: training - CANCELLED', 'Atlas: meeting']); // under the line about the notes
});

test('answer: several days or weeks, and what comes after a day', () => {
  const { ask, titles, save } = setup();
  const first = (text) => ask(text).split('\n')[0];
  for (const text of ['what is on between 10 and 14 January?', 'what is on from 10 to 14 January?', 'what is on 10-14 January?', 'what is on January 10-14?']) assert.equal(first(text), 'For 10-14 January 2027:', text);
  assert.equal(first('ce avem între 28 decembrie și 12 ianuarie?'), 'Pentru 28 decembrie - 12 ianuarie 2027:');
  for (const text of ['what is on in weeks 13-14?', 'what is on in weeks 13 and 14?']) assert.equal(first(text), 'For weeks 13-14 (11-24 January 2027):', text);
  assert.equal(first('ce avem în săptămânile 13 și 14?'), 'Pentru săptămânile 13-14 (11-24 ianuarie 2027):');
  // "After" leaves the day itself out, and does not end with the week.
  save('add delta/party\nwhen: 12.01 20:00\n\nadd delta/gala\nwhen: 05.03 20:00');
  for (const [text, start] of [['what is on after 12 January?', 'After 12 January 2027:'], ['ce avem după 12 ianuarie?', 'După 12 ianuarie 2027:']]) {
    const [intro, ...found] = titles(text);
    assert.equal(intro, start);
    assert.deepEqual([found.includes('Delta: party'), found.includes('Delta: training'), found.includes('Delta: gala')], [false, false, true], text);
  }
  assert.ok(first('what is on before 13 January?').startsWith('For '));
});

test('answer: several weeks have the entries of all their days, up to the last week that has a number', () => {
  const { ask, titles, kb } = setup();
  // The dated ones are on 12, 17 and 21 January, so the last one is only in the second week.
  assert.deepEqual(titles('what is on in weeks 13-14?'), ['Atlas: review', 'Orion: report 3 - NOT CONFIRMED', 'Delta: training', 'Atlas: meeting', 'Delta: plan', 'Sigma: ședință']);
  // There is no week 15, and what is on in week 14 is still on.
  const ofWeek14 = titles('what is on in week 14?');
  assert.deepEqual(ofWeek14, ['Atlas: review', 'Orion: report 3 - NOT CONFIRMED', 'Sigma: ședință', 'Atlas: meeting']);
  for (const text of ['what is on in weeks 14-15?', 'what is on in weeks 14 to 16?']) assert.deepEqual(titles(text), ofWeek14, text);
  assert.equal(ask('what is on in weeks 15-16?'), 'Nothing is saved for week 15.');
  // Without a first day they have no last one, or this would be about all the days up to the end of week 14.
  assert.equal(ask('what is due by weeks 15-16?'), 'Nothing is saved about deadlines for week 15.');
  assert.equal(ask('ce termene avem până în săptămânile 15-16?'), 'Nu am nimic salvat despre termene pentru săptămâna 15.');
  const empty = setup('add delta/training\nwhen: 12.01 12:00');
  assert.equal(empty.ask('what is on in weeks 14-15?'), 'Nothing is saved for 18-24 January 2027.');
  assert.equal(empty.ask('ce avem în săptămânile 14-15?'), 'Nu am nimic salvat pentru 18-24 ianuarie 2027.');
  // Without numbered weeks they have no days, and only what is saved for a week by its number is found.
  kb.batch({ by: 'a', chatId: 'a', source: '' }, (tx) => tx.setCalendar({ weeks: [], breaks: [] }));
  assert.deepEqual(titles('what is on in weeks 14-15?'), ['Atlas: review', 'Orion: report 3 - NOT CONFIRMED']);
  assert.equal(ask('what is on in weeks 15-16?'), 'Nothing is saved for week 15.');
});

test('answer: a day in the name of a thing is no time that is asked about', () => {
  const { ask, titles } = setup('add monday meeting\nwhen: 14.01 10:00\n\nadd 8 martie/serbare\nwhen: 05.03 18:00\n\nadd atlas/visit\nwhen: 21.12 09:00');
  for (const text of ['when is the monday meeting?', 'monday meeting']) assert.deepEqual(titles(text), ['Monday meeting'], text);
  assert.deepEqual(titles('când e serbarea de 8 martie?'), ['8 martie: serbare']);
  assert.match(ask('what is on on Monday?'), / For Monday, 21 December:\n\nAtlas: visit\n/);
});

test('answer: what is asked for and not saved is said, unless a text can hold it', () => {
  const { ask, titles } = setup('add gala\nwhen: 5.01\n\nadd gala/review\nwhen: week 13\n\nadd orion/form\nurl: https://example.org/f\n\nadd orion/plan\nwhen: 6.01 10:00\ntext: Ana brings it.');
  for (const [question, said] of Object.entries({
    'at what hour is the gala?': 'The hour is not saved.', 'la ce oră e gala?': 'Ora nu e salvată.',
    'what day is the gala review?': 'The day is not saved, only the week.', 'în ce zi e gala review?': 'Ziua nu e salvată, doar săptămâna.',
    'when is the orion form?': 'The date is not saved.', 'când e orion form?': 'Data nu e salvată.',
    'how many points is the gala?': 'The points are not saved.', 'câte puncte are gala?': 'Punctajul nu e salvat.',
    'who runs the gala?': 'The name is not saved.', 'cine ține gala?': 'Numele nu e salvat.',
  })) assert.ok(ask(question).startsWith(`${said} `), `${question}: ${ask(question)}`);
  for (const text of ['who brings the orion plan?', 'at what hour is the orion plan?', 'when is the gala?']) assert.match(titles(text)[0], /^(?:Orion: plan|Gala)$/, text);
});

test('answer: what is shown only until a day says so, unless it has a day of its own', () => {
  const { ask } = setup('add notar/program\ntext: 9-13.\nuntil: 20.01\n\nadd atlas/visit\nwhen: 14.01\nuntil: 15.01\n\nadd atlas/lab\nwhen: every fri 10:00\nuntil: 22.01');
  assert.match(ask('notar'), /\nPână pe: 20 ianuarie 2027\n9-13\./);
  assert.match(ask('when is the atlas lab?'), /\nUntil: 22 January 2027\n/);
  assert.doesNotMatch(ask('when is the atlas visit?'), /Until/);
});
