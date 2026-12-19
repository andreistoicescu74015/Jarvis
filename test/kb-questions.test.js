// Questions the way people type them on a phone, against a base of every kind of entry. Each one lists the
// entries it has to find, by key, in order; `!` at the start says that the answer first says what is not there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { answer } from '../src/kb/answer.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-12-19'; // a Saturday, before a break of two weeks

const BASE = `add atlas/meeting
when: 21.12 10:00-11:00
where: Room 2
text: Bring the plan.

add atlas/report-2
kind: deadline
when: 23.12 18:00

add orion/report-3
when: week 13-14

add algebra/examen
when: 25.01 09:00
where: Sala 204
for: 101, 102

add fizica/examen
when: 27.01 12:00
where: Sala 310

add algebra/curs
when: every tue 08:00-10:00

add engleza/curs
when: every thu 16:00-18:00

cancel engleza/curs

add programare/laborator
when: every thu 12:00-14:00 (101)
when: every fri 12:00-14:00 (102)

add programare/proiect
kind: deadline
when: 14.01 23:59

add office/parking
text: The garage closes at 22:00.

add secretariat/program
text: Luni-joi 10:00-13:00. Vineri inchis.

add biblioteca/program
text: Sambata 9-14.

add invoices/form
url: Invoice form = https://example.org/invoice

add platforma
url: Platforma = https://example.org/platform

add facturi
text: Facturile se trimit pe email la contabilitate.

add it/support
text: Write to support@example.org.

add la/workshop
when: 08.01 10:00

add erasmus/burse
text: Cererile se depun la decanul facultatii in ianuarie.

add holiday
kind: rule
when: 24.12
text: The office is closed.

add safety/training
when: 13.01 09:00

add fire/training-evacuation
when: 15.01 09:00

add old/meeting
when: 01.12 09:00

alias algebra
to: matematica

alias programare
to: informatica aplicata`;

function setup({ weeks = true, text = BASE } = {}) {
  const { kb } = createStore();
  const breaks = [{ from: '2026-12-21', to: '2027-01-03' }];
  if (weeks) kb.batch({ by: 'a', chatId: 'a', source: '' }, (tx) => tx.setCalendar({ weeks: buildWeeks('2026-10-05', 14, breaks), breaks }));
  const editor = createEditor(kb, { isAdmin: () => true, today: () => TODAY });
  const who = { by: 'a', chatId: 'a' };
  for (const part of text.split(/\n\n(?=cancel)/).flatMap((p) => (p.startsWith('cancel') ? [p.split('\n\n')[0], p.split('\n\n').slice(1).join('\n\n')] : [p]))) {
    assert.equal(editor.propose(who, part).problems, undefined, part);
    editor.confirm(who);
  }
  /** The keys in an answer, with `!` in front when it starts by saying that something is not saved. */
  const keys = (question, today = TODAY) => {
    const out = answer(question, kb, { today });
    if (out === undefined) return '?';
    const says = /^(?:Nu am nimic salvat|Nothing is saved)/.test(out) ? '! ' : '';
    const byTitle = new Map(kb.heads().map((e) => [toPlain(kb.node(e.key).label), e.key]));
    const found = toPlain(out).split('\n').map((line) => byTitle.get(line.replace(/ (?:- (?:ANULAT|CANCELLED)|\((?:a trecut|past)\))$/, ''))).filter(Boolean);
    return (says + found.join(', ')).trim();
  };
  return { kb, keys, ask: (q, today = TODAY) => toPlain(answer(q, kb, { today }) ?? '?') };
}

const check = (keys, table, today) => {
  for (const [question, want] of Object.entries(table)) assert.equal(keys(question, today), want, question);
};

test('questions: a thing means the same in both languages', () => {
  check(setup().keys, {
    'când e ședința?': 'atlas/meeting',
    'cand e sedinta atlas': 'atlas/meeting',
    'when is the meeting': 'atlas/meeting',
    'care e termenul la raportul 2 atlas': 'atlas/report-2',
    'unde e formularul pentru facturi?': 'invoices/form',
    'when is the algebra exam': 'algebra/examen',
    'cum se trimit facturile?': 'invoices/form, facturi',
    'unde se afla parcarea': 'office/parking',
  });
});

test('questions: dates and months, written in every usual way', () => {
  check(setup().keys, {
    'ce e pe 21 decembrie': 'atlas/meeting',
    'ce e pe 21.12?': 'atlas/meeting',
    'what is on 21 December?': 'atlas/meeting',
    'what is on December 21st': 'atlas/meeting',
    'ce avem luni 21 dec': 'atlas/meeting',
    'examen 25 ianuarie': 'algebra/examen',
    'ce avem pe 25.01': 'algebra/examen',
    'what is on 25 January 2027': 'algebra/examen',
    'ce e intre 25-27 ianuarie': 'algebra/examen, algebra/curs, fizica/examen',
    'ce examene avem in ianuarie': 'algebra/examen, fizica/examen',
    'what exams are there next month': 'algebra/examen, fizica/examen',
    'mai sunt examene?': 'algebra/examen, fizica/examen', // "mai" is "more", not May
    'may I have the invoice form': 'invoices/form',
    'ce e poimaine': 'atlas/meeting',
    'ce avem peste 2 zile': 'atlas/meeting',
    'what was on yesterday': 'programare/laborator',
    'cand e sedinta de la 10.30': 'atlas/meeting', // an hour, not a date
  });
});

test('questions: what happens every week shows on its days, with numbered weeks and without', () => {
  for (const weeks of [true, false]) {
    const { keys } = setup({ weeks });
    check(keys, { 'ce avem marti 12 ianuarie': weeks ? 'algebra/curs, orion/report-3' : 'algebra/curs', 'ce e vineri 8 ianuarie': 'la/workshop, programare/laborator' });
  }
  const { keys } = setup();
  check(keys, {
    'ce avem marti': '!', // in the break
    'ce avem marti 9 martie': 'algebra/curs', // after the last numbered week
    'what is on in week 13': 'orion/report-3, algebra/curs, safety/training, programare/laborator, engleza/curs, programare/proiect, fire/training-evacuation',
    'ce e in saptamana 40': '!',
  });
  assert.match(setup().ask('ce e in saptamana 40'), /^Nu am nimic salvat pentru săptămâna 40\.$/);
  assert.equal(setup({ weeks: false }).keys('what is in week 13'), 'orion/report-3'); // found by its number alone
});

test('questions: an answer about a day is in the order of the day, with only the times of that day', () => {
  const { keys, ask } = setup();
  check(keys, { 'ce avem joi 14 ianuarie': 'programare/laborator, engleza/curs, programare/proiect, orion/report-3' });
  assert.doesNotMatch(ask('ce avem joi 14 ianuarie'), /vineri/);
});

test('questions: a day that has nothing does not hide what is known about the subject', () => {
  const { keys, ask } = setup();
  check(keys, {
    'e deschis secretariatul vineri': '! secretariat/program',
    'biblioteca sambata': '! biblioteca/program',
    'is the atlas meeting on friday': '! atlas/meeting',
    'sedinta vineri': '!',
  });
  assert.match(ask('e deschis secretariatul vineri'), /^Nu am nimic salvat despre Secretariat pentru 25 decembrie\. Ce știu despre Secretariat:/);
});

test('questions: a number is a group only when it can be one', () => {
  const { keys, ask } = setup();
  check(keys, {
    'cand e examenul la algebra in sala 204': 'algebra/examen',
    'unde e sala 204': 'algebra/examen',
    'e 100% sigur?': '?',
    'cand e examenul la algebra pentru 101': 'algebra/examen',
    'laborator programare 102': 'programare/laborator',
    'examen algebra grupa 103': '!',
  });
  assert.match(ask('laborator programare 102'), /vineri/);
  assert.doesNotMatch(ask('laborator programare 102'), /joi/);
  assert.equal(ask('examen algebra grupa 103'), 'Nu am nimic salvat despre Algebra pentru grupa 103.');
});

test('questions: a word that only looks like another is not the same word', () => {
  check(setup().keys, {
    platforma: 'platforma', // not "plata"
    'link platforma': 'platforma',
    'unde e proiectorul': '?', // not "proiect"
    'cine face testament': '?', // not "test"
    'ce laboratoare avem': 'programare/laborator',
    'rapoartele atlas': 'atlas/report-2',
  });
});

test('questions: several subjects at once, also when one has a longer name', () => {
  check(setup().keys, {
    'examen algebra si fizica': 'algebra/examen, fizica/examen',
    'proiect informatica aplicata si examen fizica': 'programare/proiect, fizica/examen',
    'matematica': 'algebra/curs, algebra/examen',
  });
});

test('questions: short names count only in capitals, also as the first word', () => {
  check(setup().keys, { LA: 'la/workshop', 'IT support': 'it/support', 'workshop in LA': 'la/workshop', 'when is it': '?', 'merg la munte': '?' });
});

test('questions: an unknown subject is said to be unknown before its kind is listed', () => {
  const { keys, ask } = setup();
  check(keys, {
    'cand e examenul la chimie': '! algebra/examen, fizica/examen',
    'when is the chemistry exam': '! algebra/examen, fizica/examen',
    'when is the evacuation training': 'fire/training-evacuation',
    'when is the safety training': 'safety/training',
    'cand incepe examenul': 'algebra/examen, fizica/examen',
    'cand e nunta': '?',
    'cand e examenul chimie': '! algebra/examen, fizica/examen',
    'cand e examenul programat': 'algebra/examen, fizica/examen',
    'cand e examenul algebra': 'algebra/examen',
  });
  assert.match(ask('cand e examenul la chimie'), /^Nu am nimic salvat despre chimie\. Ce știu despre examen:/);
  assert.equal(ask('when is the review'), 'Nothing is saved about review.');
  assert.equal(ask('trainingul e si vinerea asta?'), 'Nu am nimic salvat despre training pentru 25 decembrie.');
});

test('questions: one word of many somewhere in a text is no answer', () => {
  check(setup().keys, {
    'cine e decanul facultatii': 'erasmus/burse', // both words are there
    'cine e decanul de la chimie': '?',
    'cand incepe semestrul 2': '?',
    'cat costa un abonament la sala': '?',
    'contabilitate email': 'facturi',
    garage: 'office/parking',
  });
});

test('questions: the past stays out unless it is asked for, and today is not past', () => {
  const { keys, ask } = setup();
  check(keys, { 'ce sedinte sunt': 'atlas/meeting', 'old meeting': 'old/meeting', 'what was on 1 December': 'algebra/curs, old/meeting' });
  assert.match(ask('old meeting'), /\(past\)/);
  check(keys, { 'ce sedinta e azi': 'atlas/meeting' }, '2026-12-21');
  assert.doesNotMatch(ask('atlas meeting', '2026-12-21'), /past/);
  assert.match(ask('atlas meeting', '2026-12-22'), /past/);
});

test('questions: this week runs from today to Sunday, next week from Monday', () => {
  const { keys } = setup();
  check(keys, { 'ce avem saptamana asta': '!', 'ce avem sapt viitoare': 'atlas/meeting, atlas/report-2, holiday', 'what is on this week': '!' });
  check(keys, { 'what is on this week': 'atlas/report-2, holiday', 'ce e in weekend': '!' }, '2026-12-22');
});

test('questions: asked in English or in Romanian, also without small words', () => {
  const { ask } = setup();
  assert.match(ask('atlas meeting'), /When: Monday/);
  assert.match(ask('sedinta atlas'), /Când: luni/);
  assert.match(ask('ce avem in 2 zile'), /Când: luni/);
});
