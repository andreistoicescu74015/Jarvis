// Questions the way people type them on a phone, against a base of every kind of entry. Each one lists the
// entries it has to find, by key, in order; `!` at the start says that the answer first says what is not there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { answer } from '../src/kb/answer.js';
import { isUsual, means } from '../src/kb/asked.js';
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
    const says = /^(?:Nu am nimic salvat|Nothing is saved|The [^.\n]+ (?:is|are) not saved\.|[^.\n]+ nu (?:e salvat[ăa]?|sunt salvate)\.)/.test(out) ? '! ' : '';
    const byTitle = new Map(kb.heads().map((e) => [toPlain(kb.node(e.key).label), e.key]));
    const found = toPlain(out).split('\n').map((line) => byTitle.get(line.replace(/ (?:- (?:ANULAT|CANCELLED|NECONFIRMAT|NOT CONFIRMED)|\((?:a trecut|past)\))$/, ''))).filter(Boolean);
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
    'when is the secretary there?': 'secretariat/program',
    'care e programul la secretară?': 'secretariat/program',
  });
});

test('questions: the hours of something that is not saved are not those of something else', () => {
  const { keys, ask } = setup();
  assert.match(ask('care e programul cantinei?'), /^Nu am nimic salvat despre "cantinei"\. Ce știu despre program:\n/); // in quotes, because no form of the word is right in every sentence
  for (const q of ['what are the opening hours of the canteen?', 'what is the schedule of the canteen?', 'care e programul cantinei?', 'ore de program la cantină']) assert.match(keys(q), /^! .*secretariat\/program/, q);
  for (const q of ['what are the opening hours of the secretariat?', 'what is the schedule of the secretariat?', 'care e programul secretariatului?']) assert.equal(keys(q), 'secretariat/program', q);
});

test('questions: what is to be handed in is asked for in many words', () => {
  const { keys } = setup();
  for (const question of ['what deadlines are there?', 'what do I have to submit?', 'what do I hand in?', 'ce predau?', 'ce predăm?', 'ce e de predat?']) assert.equal(keys(question), 'atlas/report-2, programare/proiect', question);
  check(keys, {
    'what must be submitted by Friday?': 'atlas/report-2',
    'when do I submit the project?': 'programare/proiect',
    'ce predăm pe 14 ianuarie?': 'programare/proiect', // and no course of that day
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
    'ce avem pe 25 si 26 ianuarie': 'algebra/examen, algebra/curs',
    'what is on from 25 to 27 january': 'algebra/examen, algebra/curs, fizica/examen',
    'ce examene avem in ianuarie': 'algebra/examen, fizica/examen',
    'what exams are there next month': 'algebra/examen, fizica/examen',
    'mai sunt examene?': 'algebra/examen, fizica/examen', // "mai" is "more", not May
    'may I have the invoice form': 'invoices/form',
    'ce e poimaine': 'atlas/meeting',
    'ce avem peste 2 zile': 'atlas/meeting',
    'ce avem la trei luni': 'atlas/meeting',
    'astept raspuns de doua luni': '?', // months, not Monday
    'ce avem in 2 luni': '?',
    'what was on yesterday': 'programare/laborator',
    'cand e sedinta de la 10.30': 'atlas/meeting', // an hour, not a date
    'examene ianuarie': 'algebra/examen, fizica/examen',
    'examene februarie': '!',
    'ce avem luni, douazeci si unu decembrie': 'atlas/meeting', // the weekday says more
    'whats on tmr': '!',
  });
});

test('questions: a week can be said by its days, by its number, or as the rest of this one', () => {
  const { ask } = setup();
  const starts = (table) => {
    for (const [question, want] of Object.entries(table)) assert.equal(ask(question).split('\n')[0], want, question);
  };
  starts({
    'săptămâna 11-17 ianuarie': 'Pentru 11-17 ianuarie 2027:', // and not week 11
    'ce avem în săptămâna 11 - 17 ianuarie?': 'Pentru 11-17 ianuarie 2027:',
    'what is on in the week of 13 January?': 'For 11-17 January 2027:',
    'ce avem în săptămâna din 11.01?': 'Pentru 11-17 ianuarie 2027:',
    'săptămâna 12 ianuarie': 'Pentru 11-17 ianuarie 2027:',
    'the second week of January': 'For 11-17 January 2027:', // the first one has its first Thursday
    'week 2 of January': 'For 11-17 January 2027:',
    'săptămâna 2 din ianuarie': 'Pentru 11-17 ianuarie 2027:',
    'prima săptămână din ianuarie': 'Pentru 4-10 ianuarie 2027:',
    'ultima săptămână din ianuarie': 'Pentru 25-31 ianuarie 2027:',
    'the 3rd week of January': 'For 18-24 January 2027:',
    'second week january': 'For 11-17 January 2027:',
    'a 2-a săptămână din ianuarie': 'Pentru 11-17 ianuarie 2027:',
    'a 2a sapt din ianuarie': 'Pentru 11-17 ianuarie 2027:',
    'week 5 of January': 'For 1-31 January 2027:', // it has four
    'ce avem în ian?': 'Pentru 1-31 ianuarie 2027:',
    'week 13': 'For week 13 (11-17 January 2027):',
    'săptămâna 13, joi?': 'Pentru săptămâna 13 (11-17 ianuarie 2027):',
    'the rest of the week': 'Nothing is saved for 19-20 December.',
    'ce mai avem până la sfârșitul săptămânii?': 'Nu am nimic salvat pentru 19-20 decembrie.',
  });
});

test('questions: the plan of a day is what the day has, and then what is called a plan', () => {
  const { keys, ask } = setup();
  check(keys, {
    "what's the plan for 25 January?": 'algebra/examen',
    'care e planul pe 25 ianuarie?': 'algebra/examen',
    'ce program avem pe 25 ianuarie?': 'algebra/examen, secretariat/program, biblioteca/program',
    "what's the schedule for 25 January?": 'algebra/examen, secretariat/program, biblioteca/program',
    'ce program are secretariatul pe 25 ianuarie?': 'secretariat/program',
  });
  assert.equal(ask("what's the plan for tomorrow?"), 'Nothing is saved for 20 December.');
  assert.match(ask('ce program avem mâine?'), /^Nu am nimic salvat pentru 20 decembrie\. Ce știu despre program:\n\nSecretariat: program\n/);
  // A plan with a day of its own, or one that is called just so, is what was asked for.
  const other = setup({ text: 'add atlas/plan\nkind: deadline\nwhen: 20.01\n\nadd program\ntext: Luni-vineri, 9-17.\n\nadd atlas/meeting\nwhen: 20.01 10:00' });
  check(other.keys, { 'is the plan for 20 January?': 'atlas/plan', 'care e programul pe 20 ianuarie?': 'program' });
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

test('questions: which week it is now, when the weeks are numbered', () => {
  const { keys, ask } = setup();
  for (const question of ['what week is it?', 'what week is it now', 'which week is it', 'what week are we in?', 'which week are we in', 'what week is this', 'hello, what week is it today?', 'do you know what week it is?', 'hey what week is it pls']) {
    assert.equal(ask(question, '2027-01-18'), 'It is week 14 (18-24 January).', question);
  }
  for (const question of ['în ce săptămână suntem?', 'in ce saptamana suntem acum', 'ce săptămână e?', 'ce saptamana e acum', 'ce săptămână este azi?', 'a câta săptămână e?', 'in a cata saptamana suntem', 'ce săptămână avem?', 'stie cineva in ce sapt. suntem?', 'nu stiu ce săpt. e']) {
    assert.equal(ask(question, '2027-01-24'), 'Este săptămâna 14 (18-24 ianuarie).', question); // a Sunday
  }
  assert.equal(ask('what week is it?', '2027-01-03'), 'This week is a break and has no number. Next is week 12 (4-10 January).');
  assert.equal(ask('ce saptamana e?', '2027-01-03'), 'Săptămâna aceasta e pauză și nu are număr. Urmează săptămâna 12 (4-10 ianuarie).');
  assert.equal(ask('ce saptamana e?', '2026-10-01'), 'Săptămâna aceasta nu are număr. Urmează săptămâna 1 (5-11 octombrie).');
  assert.equal(ask('what week is it?', '2027-01-25'), 'This week has no number.');
  assert.equal(ask('ce saptamana e?', '2027-01-25'), 'Săptămâna aceasta nu are număr.');
  check(keys, {
    'in ce saptamana e examenul?': 'algebra/examen, fizica/examen', // about the thing, with the number of its week if it has one
    'what week is the algebra exam?': 'algebra/examen',
    'in ce saptamana e?': '?', // which may be asked after an answer about the exam
    'what week are we off?': '?',
    'which week is it next?': '?',
    'what week is it next week?': 'atlas/meeting, atlas/report-2, holiday', // about that time
    'what is on this week': '!',
    'ce e saptamana asta': '!',
  });
  const numbered = setup({ text: 'add atlas/exam\nwhen: 19.01 09:00\nwhen: 25.01' });
  assert.match(numbered.ask('what week is the atlas exam?'), /^Atlas: exam\nWhen:\n- Tuesday, 19 January 2027, 09:00 \(week 14\)\n- Monday, 25 January 2027\n/);
  assert.match(numbered.ask('în ce săptămână e examenul la atlas?'), /\n- marți, 19 ianuarie 2027, ora 09:00 \(săptămâna 14\)\n/);
  assert.doesNotMatch(numbered.ask('when is the atlas exam?'), /week/);
  const two = 'It is week 14 (18-24 January).\n\nAlgebra: examen\nWhen: Monday, 25 January, 09:00\n';
  for (const question of ['what week is it? when is the algebra exam?', 'what week is it and when is the algebra exam?']) assert.ok(ask(question, '2027-01-18').startsWith(two), question);
  const unnumbered = setup({ weeks: false, text: 'add botez\ntext: Programare cu doua saptamani inainte.' });
  assert.equal(unnumbered.ask('what week is it?'), 'This week has no number.');
  assert.equal(unnumbered.ask('in ce saptamana suntem?'), 'Săptămâna aceasta nu are număr.');
});

test('questions: an answer about a day is in the order of the day, with only the times of that day', () => {
  const { keys, ask } = setup();
  check(keys, { 'ce avem joi 14 ianuarie': 'programare/laborator, engleza/curs, programare/proiect, orion/report-3' });
  assert.doesNotMatch(ask('ce avem joi 14 ianuarie'), /vineri/);
});

test('questions: a day that has nothing does not hide what is known about the subject', () => {
  const { keys, ask } = setup();
  check(keys, {
    'e deschis secretariatul vineri': 'secretariat/program', // opening hours have no time of their own
    'biblioteca sambata': 'biblioteca/program',
    'programul de vineri': '! secretariat/program, biblioteca/program', // nothing takes place then, and this is what else is called so
    'is the atlas meeting on friday': '! atlas/meeting',
    'sedinta vineri': '!',
  });
  // A thing of every week says when it is again, because the day that was asked about is not one of its days.
  assert.match(ask('do I have the programming lab this friday?'), /^Nothing is saved about Programare for 25 December\. .+ What I know about Programare:\n\nProgramare: laborator\nWhen:\n- every Thursday, 12:00-14:00 \(group 101\), next on 7 January 2027\n- every Friday, 12:00-14:00 \(group 102\), next on 8 January 2027\n/);
  assert.match(ask('is the atlas meeting on friday'), /^Nothing is saved about Atlas for 25 December\. There is a break, 21 December - 3 January 2027\. What I know about Atlas:/);
  // What else there is on that day is not denied.
  assert.equal(ask('what deadlines are there on monday?'), 'Nothing is saved about deadlines for 21 December.');
  assert.equal(ask('ne vedem miercuri?'), 'Nu am nimic salvat despre ședință pentru 23 decembrie. Este pauză, 21 decembrie - 3 ianuarie 2027.');
  assert.equal(ask('ce e in sala 310 luni?'), 'Nu am nimic salvat despre Sala 310 pentru 21 decembrie. Este pauză, 21 decembrie - 3 ianuarie 2027.');
  // The word that says what a longer name is about is enough.
  const long = setup({ text: 'add taxa scolarizare\nkind: deadline\nwhen: 15.01\n\nadd atlas/office rules\ntext: x\n\nadd algebra/curs\nwhen: every mon 08:00' });
  assert.match(long.ask('se plateste taxa saptamana asta?'), /^Nu am nimic salvat despre Taxa scolarizare pentru 19-20 decembrie\. Ce știu despre Taxa scolarizare:\n/);
  check(long.keys, { 'are there rules for tomorrow?': 'atlas/office-rules', 'is the office open tomorrow?': '!', 'am nevoie de o curea maine?': '!' });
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

test('questions: a room is not the subject Sales', () => {
  const { keys } = setup({ text: 'add atlas/sedinta\nwhen: 21.12 10:00\nwhere: Sala 5\n\nadd Sales/report\nkind: deadline\nwhen: 15.01' });
  check(keys, { 'in ce sala e sedinta?': 'atlas/sedinta', 'ce e in sala 5?': 'atlas/sedinta', 'when is the sales report due?': 'sales/report', 'raportul de vanzari': 'sales/report' });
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

test('questions: a name that is also a small word is found in capitals, and in no other question', () => {
  const { keys } = setup({ text: 'add IT\ntext: The helpdesk is in Room 3.\n\nadd LA\nwhen: 22.12 10:00\n\nadd WHO/visit\nwhen: 21.12 12:00\n\nadd atlas/meeting\nwhen: 21.12 09:00\nwhere: Room 2\n\nadd atlas/IT\ntext: Ask Ana.' });
  check(keys, {
    'where is it?': '?',
    'when is the atlas meeting and where is it?': 'atlas/meeting',
    'ce e la Atlas?': 'atlas/meeting, atlas/it',
    'who is at the atlas meeting?': '! atlas/meeting',
    'what is IT?': 'it, atlas/it',
    'când e LA?': 'la',
    'when is the visit?': 'who/visit',
    'atlas IT': 'atlas/it',
  });
});

test('questions: the time of one thing is not given for that of another, which is asked for by its name', () => {
  const { keys, ask } = setup({ text: 'add Fizică/examen\nwhen: 25.01 09:00\nwhere: Sala 310\n\nadd Algebră/examen\nwhen: 28.01 09:00\ntext: Restanța e pe 12 februarie. Intrarea e prin curte.\n\nadd Atlas/meeting\nwhen: 11.01 10:00\nwhere: Room 2\n\nadd Burse/cereri\nkind: deadline\nwhen: 15.01 12:00' });
  check(keys, {
    'when is the retake of the physics exam?': '! fizica/examen',
    'când e restanța la fizică?': '! fizica/examen',
    'cand sunt rezultatele de la fizica': '! fizica/examen',
    'where is the entrance for the physics exam?': '! fizica/examen',
    "when's the bus for the meeting?": '! atlas/meeting',
    // Its own text has it, or the word asks for the time or the place itself.
    'când e restanța la algebră?': 'algebra/examen',
    'unde e intrarea la examenul de algebră?': 'algebra/examen',
    'where is the location of the meeting?': 'atlas/meeting',
    'unde e locul pentru ședință?': 'atlas/meeting',
    'când e depunerea la burse?': 'burse/cereri',
    'când e înscrierea la fizică?': '! fizica/examen',
    'when is the beginning of the physics exam?': 'fizica/examen',
    'când e gata la fizică?': 'fizica/examen',
    'când e mutată la fizică?': 'fizica/examen',
    'când e limita la burse?': 'burse/cereri',
    'what is the status of the physics exam?': 'fizica/examen',
    'unde e linkul pentru ședință?': '! atlas/meeting', // it has none
  });
  assert.match(ask('when is the retake of the physics exam?'), /^Nothing is saved about "retake"\. What I know about Fizică:\n\nFizică: examen\nWhen: /);
});

test('questions: what an entry shows, or says in words, is not said to be missing', () => {
  const { keys } = setup({ text: `add Istorie/examen\nwhen: 25.01-29.01\ntext: x\n\nadd Chimie/examen\nwhen: week 14\ntext: Grupa 101 marți la 9, grupa 102 joi la 11.\n\nadd Trip\nwhen: 15.01\ntext: We leave at noon.\n
add Sondaj/formular\nurl: Sondaj = https://example.org/s\nnote: Se închide pe 10 ianuarie.\n\nadd Abonament\nurl: https://example.org/c\nuntil: 10.01\n\nadd Istorie/proiect\nkind: deadline\nwhen: 20.01\nnote: Valorează 30 de puncte.\n\nadd Fizică/examen\nwhen: 21.01 09:00\nwhere: Sala 1\n\nadd Fizică/restanță\nwhen: 10.02 09:00\nwhere: Sala 12` });
  check(keys, {
    'în ce zi e examenul la chimie?': 'chimie/examen',
    'what time is the trip?': 'trip',
    'what day is the trip?': 'trip',
    'unde e linkul pentru sondaj?': 'sondaj/formular',
    'where is the link for the sondaj form?': 'sondaj/formular',
    'când se termină abonamentul?': 'abonament',
    'câte puncte are proiectul la istorie?': 'istorie/proiect',
    'what times are the physics exams?': 'fizica/examen',
    'when is the physics retake?': 'fizica/restanta',
    'when is the retake of the physics exam?': 'fizica/examen, fizica/restanta',
    // And this is still missing.
    'what time is the history exam?': '! istorie/examen',
    'câte puncte are examenul la fizică?': '! fizica/examen',
  });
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
    // The group of the one who asks is no subject.
    'cand e examenul grupei mele?': 'algebra/examen, fizica/examen',
    'cand are examen grupa mea?': 'algebra/examen, fizica/examen',
  });
  assert.match(ask('cand e examenul la chimie'), /^Nu am nimic salvat despre "chimie"\. Ce știu despre examen:/);
  assert.equal(ask('when is the review'), 'Nothing is saved about review.');
  assert.equal(ask('trainingul e si vinerea asta?'), 'Nu am nimic salvat despre training pentru 25 decembrie. Este pauză, 21 decembrie - 3 ianuarie 2027.');
});

test('questions: a thing that is not saved gets no list of what else a day has', () => {
  const { keys, ask } = setup();
  // The word is a usual one, or stands after "at", "about" or the like. It is said as it was typed, in quotes.
  for (const [question, word] of Object.entries({
    'is the canteen open tomorrow?': 'canteen',
    'What about the Canteen on 25 January?': 'Canteen',
    'what is there for a wedding on 25 January?': 'wedding',
    'what do you know about strikes on 25 January?': 'strikes',
    'what is on at the cinema on 25 January?': 'cinema',
    'what is on in room 7 on 25 January?': 'room 7',
    'what is on at the canteen on 25 January, do you know?': 'canteen',
    canteen: 'canteen',
  })) assert.equal(ask(question), `Nothing is saved about "${word}".`, question);
  for (const [question, word] of Object.entries({
    'e deschisă cantina mâine?': 'cantina',
    'ce e la cantină pe 25 ianuarie?': 'cantină',
    'ce e la *Cantină* pe 25 ianuarie?': 'Cantină',
    'ce avem pentru nuntă pe 25 ianuarie?': 'nuntă',
    'ce știi despre grevă pe 25 ianuarie?': 'grevă',
    'ce avem de la piscină pe 25 ianuarie?': 'piscină',
    'La cantina mare, ce e pe 25 ianuarie?': 'cantina',
    'cantina, când e deschisă pe 25 ianuarie?': 'cantina',
    'Cantina?': 'Cantina',
  })) assert.equal(ask(question), `Nu am nimic salvat despre "${word}".`, question);
  assert.equal(ask(`ce e la ${'x'.repeat(30)} pe 25 ianuarie?`), `Nu am nimic salvat despre "${'x'.repeat(30)}".`);
  check(keys, {
    [`ce e la ${'x'.repeat(31)} pe 25 ianuarie?`]: '?', // too long to be said back
    'is the canteen open?': '?', // no day
    piscina: '?', // not a usual word, so it can be anything
  });
});

test('questions: a question about a day keeps its answer, whatever other words it has', () => {
  const { keys } = setup();
  for (const question of [
    'ce avem frumos pe 25 ianuarie?', 'what is nice on 25 January?', 'ce avem la facultate pe 25 ianuarie?', 'ce avem la serviciu pe 25 ianuarie?', 'what do we have at school on 25 January?',
    'what is on for the team on 25 January?', 'any news for 25 January?', 'what is on at 9am on 25 January?', 'ce avem pentru dimineața de 25 ianuarie?', 'what is there for sure on 25 January?', 'ce e la noi pe 25 ianuarie?', 'ce avem la prânz pe 25 ianuarie?', 'ce e la ordinea zilei pe 25 ianuarie?', 'ce avem de la 9 la 12 pe 25 ianuarie?', 'ce avem pentru 101 pe 25 ianuarie?',
    'ce e la matematică pe 25 ianuarie?', 'ce e în sala 204 pe 25 ianuarie?', 'în ce sală avem pe 25 ianuarie?', 'ce săli avem pe 25 ianuarie?', 'la ce etaj avem pe 25 ianuarie?', 'ce e sigur pe 25 ianuarie?', 'are you sure about 25 January?',
  ]) assert.equal(keys(question), 'algebra/examen', question);
  check(keys, {
    'what is at the office on 25 January?': 'office/parking', // something is saved under that name
    'ce e la bibliotecă pe 25 ianuarie?': 'biblioteca/program',
    'ce e la decan pe 25 ianuarie?': 'erasmus/burse', // it is in the text of that one
    'în ce sală avem pe 13 ianuarie?': 'safety/training, orion/report-3', // which have none
    'which rooms do we have on 13 January?': 'safety/training, orion/report-3',
    'ne vedem la cantină pe 21 decembrie?': 'atlas/meeting', // a meeting is asked about
    // Two questions get an answer each, and what is only told is not asked about.
    'când e examenul la fizică și ce e la cantină pe 25 ianuarie?': 'fizica/examen',
    'I was at the dentist on 1 December. What did I miss?': 'algebra/curs, old/meeting',
    'Sunt la cantină. Ce avem pe 25 ianuarie?': 'algebra/examen',
    'sunt la doctor, ce avem pe 25 ianuarie?': 'algebra/examen',
    'scuze pentru deranj, ce avem pe 25 ianuarie?': 'algebra/examen',
    'Sorry for the late question, what is on on 25 January?': 'algebra/examen',
  });
  assert.match(setup().ask('când e examenul la fizică și ce e la cantină pe 25 ianuarie?'), /\n\nNu am nimic salvat despre "cantină"\.$/);
});

test('questions: a word that is only in the text of something does not hide what a day has', () => {
  const { keys, ask } = setup({ text: 'add atlas/meeting\nwhen: 21.12 10:00\n\nadd safety/training\nwhen: 13.01 09:00\nwhere: Hall Nord\ntext: This one is important.\n\nadd birou nou/plan\ntext: x' });
  check(keys, {
    'what is important on 21 December?': 'atlas/meeting',
    'what is important on 13 January?': 'safety/training',
    'what is important?': 'safety/training',
    'is the important one confirmed?': 'safety/training',
    'ce avem la birou pe 21 decembrie?': 'atlas/meeting', // and not only at the new one
  });
  // From a name or a place it is what the question is about.
  assert.equal(ask('what is on in Nord on 8 January?'), 'Nothing is saved about "Nord" for 8 January 2027.');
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

test('questions: a room without anything else goes on from a question before it', () => {
  const { keys } = setup();
  check(keys, { 'și sala?': '?', 'which room?': '?', 'ce sală?': '?', 'sala 204': 'algebra/examen', 'unde e sala 310?': 'fizica/examen' });
});

test('questions: opening hours, a move and a place to park are found by the words people use for them', () => {
  const { keys } = setup({ text: 'add secretariat/program\ntext: Luni-vineri, 9-13.\n\nadd birou-nou/mutare\nwhen: 15.02\n\nadd parcare\ntext: Garajul se inchide la 22:00.' });
  check(keys, {
    'what are the opening hours?': 'secretariat/program',
    'office hours?': 'secretariat/program',
    'orele de program la secretariat': 'secretariat/program',
    'when are we moving?': 'birou-nou/mutare',
    'unde parchez?': 'parcare',
    'unde pot să parchez mașina?': 'parcare',
  });
});

test('questions: small talk finds nothing, whatever the entries say', () => {
  const { keys } = setup({ text: 'add sick leave\nkind: rule\ntext: Call the office before 9 if you are ill.\n\nadd livrari\nkind: rule\ntext: Curierul vine dimineata.\n\nadd echipe\nkind: rule\ntext: De cel mult trei.\n\nadd ziua portilor deschise\nwhen: 21.12 10:00\n\nadd cantina/program de dimineata\nkind: rule\ntext: x\n\nadd cantina/program de seara\nkind: rule\ntext: x\n\nadd tools\nkind: rule\ntext: Ana keeps the drill.' });
  for (const text of ['what can you do?', 'who are you?', 'buna dimineata', 'multumesc mult!', 'buna ziua']) assert.equal(keys(text), '?', text);
  check(keys, {
    'buna dimineata, ce e luni?': 'ziua-portilor-deschise',
    'cine vine dimineata?': 'livrari',
    'can you tell me who has the drill?': 'tools',
    'care e programul cantinei dimineata?': 'cantina/program-de-dimineata',
  });
});

test('questions: the past stays out unless it is asked for, and today is not past', () => {
  const { keys, ask } = setup();
  check(keys, { 'ce sedinte sunt': 'atlas/meeting', 'old meeting': 'old/meeting', 'what was on 1 December': 'algebra/curs, old/meeting' });
  assert.match(ask('old meeting'), /\(past\)/);
  check(keys, { 'ce sedinta e azi': 'atlas/meeting' }, '2026-12-21');
  assert.doesNotMatch(ask('atlas meeting', '2026-12-21'), /past/);
  assert.match(ask('atlas meeting', '2026-12-22'), /past/);
  const lab = setup({ text: 'add chimie/laborator\nwhen: 14.12 10:00\nwhen: 11.01 10:00\nwhen: 25.01 10:00' }); // every two weeks
  for (const question of ['cand e urmatorul laborator de chimie?', 'am laborator la chimie maine?']) {
    assert.match(lab.ask(question), /\nCând:\n- luni, 11 ianuarie 2027, ora 10:00\n- luni, 25 ianuarie 2027, ora 10:00\n/, question);
  }
  assert.match(lab.ask('ce laborator a fost pe 14 decembrie?'), /\nCând: luni, 14 decembrie, ora 10:00\n/);
  assert.match(lab.ask('when was the last laboratory?'), /\nWhen:\n- Monday, 14 December, 10:00\n- Monday, 11 January 2027, 10:00\n- /);
  assert.match(lab.ask('laborator chimie', '2027-01-26'), /\nCând:\n- luni, 14 decembrie 2026, ora 10:00\n- luni, 11 ianuarie, ora 10:00\n- luni, 25 ianuarie, ora 10:00\n/);
});

test('questions: last Thursday, last week and last month are behind today', () => {
  const { keys, ask } = setup({ text: 'add orion/meeting\nwhen: 27.11 10:00\n\nadd choir/meeting\nwhen: 10.12 18:00\n\nadd atlas/meeting\nwhen: 24.12 10:00\n\nadd tools\nkind: rule\ntext: Ana keeps the drill.' });
  check(keys, {
    'what meetings were there last week?': 'choir/meeting',
    'ce a fost saptamana trecuta': 'choir/meeting',
    'ce sedinte au fost luna trecuta?': 'orion/meeting',
    'last month': 'orion/meeting',
    'what meetings are there in the last week of December?': '!', // from the 28th on
    'any meeting in the fourth week of December?': 'atlas/meeting',
    'is there a meeting in the last week?': 'atlas/meeting',
    'I was away last week. What was on?': 'choir/meeting',
    'I was away last week. What did I miss?': 'choir/meeting',
    'Luna trecuta am fost plecat. Ce am pierdut?': 'orion/meeting',
    'I was here last week. Who has the drill?': 'tools', // the week is told, and not asked about
  });
  assert.equal(ask('what was on last Thursday?'), 'Nothing is saved for 17 December.');
  check(keys, { 'what was on last Thursday?': 'choir/meeting', 'ce sedinta a fost joia trecuta?': 'choir/meeting' }, '2026-12-17'); // a Thursday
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

const OFFICE = `add chimie/examen
when: 20.01 09:00

add geography/course
when: every wed 10:00-12:00

add nova/contract
kind: deadline
when: 22.01 17:00

add nova/meeting
when: 12.01 10:00

add nova/report-1
kind: deadline
when: 15.01

add nova/report-2
kind: deadline
when: 29.01

add profesor nou/program
text: Zilnic 8-20.

add picnic
when: 30.01 11:00
text: Ana takes the orders.

add stock/training
when: 28.01 10:00`;

test('questions: the usual names of a school and an office are known in both languages', () => {
  check(setup({ text: OFFICE }).keys, {
    'when is the chemistry exam': 'chimie/examen',
    'unde se tine cursul de geografie?': '! geography/course', // no place is saved
    'when is the exam of the new teacher': '! profesor-nou/program', // the words in the other order
    'cand e instruirea despre inventar': 'stock/training',
  });
  check(setup({ text: 'add orar\nurl: https://example.org/orar\n\nadd session\nwhen: 18.01 - 05.02\n\nadd algebra/rezultate\nwhen: 08.02\n\nadd attendance\nkind: rule\ntext: x\n\nadd regulament\nurl: https://example.org/regulament\n\nadd address\ntext: x\n\nadd departments\ntext: x' }).keys, {
    'where is the schedule?': 'orar',
    'cand e sesiunea?': 'session',
    'when are the results?': 'algebra/rezultate',
    'e obligatorie prezenta?': 'attendance',
    'where are the rules?': 'regulament',
    'care e adresa?': 'address',
    'ce departamente sunt?': 'departments',
  });
  check(setup({ text: 'add schedule\nurl: https://example.org/schedule' }).keys, { 'unde e orarul?': 'schedule' });
  // What has the asked word itself in its name comes before what means the same.
  check(setup({ text: 'add casa/program\ntext: x\n\nadd orar\ntext: x\n\nadd cantina/program\ntext: x' }).keys, { 'unde e orarul?': 'orar, casa/program, cantina/program', 'care e programul?': 'casa/program, cantina/program, orar' });
  check(setup({ text: 'add taxa scolarizare\nkind: deadline\nwhen: 15.01' }).keys, { 'when is the fee due?': 'taxa-scolarizare', 'until when do we pay the taxes?': 'taxa-scolarizare', 'I feel ill': '?' });
  check(setup({ text: 'add volei/antrenament\nwhen: every tue 18:00' }).keys, { 'when is the training?': 'volei/antrenament' });
  check(setup({ text: 'add volleyball/training\nwhen: every tue 18:00' }).keys, { 'cand e antrenamentul?': 'volleyball/training' });
});

// The meanings of the words are kept up to 20,000 of them, and then forgotten. This shows that forgetting them changes no
// answer. It does not show that they are forgotten: that was seen on the heap, 4 MB after 300,000 words instead of 43 MB.
test('questions: what a word means is the same after very many other words', () => {
  const read = () => ['vacanta', 'holiday', 'atlas', 'sedinta', 'colna'].map((word) => [isUsual(word), means(word, 'holiday'), means(word, 'meeting')]);
  const before = read();
  for (let n = 0; n <= 20_000; n++) isUsual(`word${n}`);
  assert.deepEqual(read(), before);
  assert.deepEqual(before, [[true, true, false], [true, true, false], [false, false, false], [true, false, true], [false, false, false]]);
});

test('questions: a word with a typing mistake is read as the one that was meant', () => {
  check(setup({ text: OFFICE }).keys, {
    'cand e exmaenul la chimei': 'chimie/examen',
    'whats the deadlnie of the contrract for nova': 'nova/contract',
    'cursul de geogarfie': 'geography/course',
    'ce avem miecruri 13 ianuarie': 'geography/course',
    'cand e training-ul?': 'stock/training',
    'wehn is the chemistry exma': 'chimie/examen', // also in a short word, when only the order is wrong
    'how mcuh is the course of geography': '! geography/course',
    'what does the course of geography csot': '! geography/course',
    'the contrast is bad': '?', // a word of its own, not "contract"
    'I lost a sock': '?', // and too short to be "stock" with a letter missing
    'ce zice lumea': '?', // not "lunea"
    'e liber un teren?': '?', // a field, and no "termen"
  });
  const { keys } = setup({ text: ['colina', 'coluna', 'marin', 'marian'].map((name) => `add ${name}/plan\ntext: x`).join('\n\n') });
  check(keys, { 'ce e la colna': '?', 'ce e la coilna': 'colina/plan', 'planul marinului': 'marin/plan' }); // the first can be either
  const own = setup({ text: 'add concediu\nkind: rule\ntext: Se cere cu o carte de munca.\n\nadd meniu\nkind: rule\ntext: Supe si salate.\n\nadd board\nkind: rule\ntext: x' });
  check(own.keys, { 'ce carte trebuie?': 'concediu', 'cand e supa?': 'meniu', 'the door is broad': '?' }); // words of their own, not "catre", "spui" and "board"
});

test('questions: a day by its number, and every week on a day', () => {
  const { keys } = setup({ text: OFFICE });
  check(keys, {
    'ce avem pe 20?': 'chimie/examen, geography/course', // nothing on 20 December, so the 20th after it
    'what is on the 22nd': 'nova/contract',
    'ce avem pe 25': '!',
    'ce avem miercurea': 'geography/course', // the next one is in the break
    'what is on wednesdays': 'geography/course',
    'ce avem miercuri': '!',
  });
});

test('questions: a weekday with an s after it is that weekday, also after "every"', () => {
  const { keys, ask } = setup();
  check(keys, { 'what do we have every fridays?': 'programare/laborator', 'ce avem jois?': 'holiday' });
  for (const [typed, meant] of [['what do we have every fridays?', 'what do we have every friday?'], ['algebra each tuesdays', 'algebra each tuesday'], ['ce avem jois?', 'ce avem joi?'], ['ce e lunis', 'ce e luni'], ['algebra on tues', 'algebra on tuesday']]) assert.equal(ask(typed), ask(meant), typed);
});

test('questions: "until Friday" and "by Friday" are all the days up to that one', () => {
  const { keys, ask } = setup();
  check(keys, {
    'ce trebuie predat pana vineri?': 'atlas/report-2',
    'what is due by Friday?': 'atlas/report-2',
    'what deadlines are there until 14 January?': 'atlas/report-2, programare/proiect',
    'ce termene sunt pana la data de 14 ianuarie': 'atlas/report-2, programare/proiect',
    'what do I have until 23rd?': 'atlas/meeting, atlas/report-2',
    'ce e pana in saptamana 12?': 'atlas/meeting, atlas/report-2, holiday, algebra/curs, programare/laborator, engleza/curs, la/workshop',
  });
  assert.equal(ask('what is due by tomorrow?'), 'Nothing is saved about deadlines for 19-20 December.');
  assert.equal(ask('what was due by yesterday?'), 'Nothing is saved about deadlines for 18 December.');
  check(keys, { 'ce e de luni pana vineri?': '!' }, '2026-12-22'); // not before that Monday
});

test('questions: "joia asta" beside a question without a time is no week', () => {
  assert.doesNotMatch(setup().ask('l-am avut săptămâna trecută și joia asta. Ce urmează?'), /undefined/);
});

const JANUARY = `add orion/workshop
when: 21.01 10:00

add algebra/exam
when: 25.01 09:00

add fizica/exam
when: 28.01 12:00

add chimie/exam
when: 11.02 10:00
certainty: tentative`;

test('questions: a number after a weekday can be an hour, so it is no day of the month', () => {
  const { keys } = setup({ weeks: false, text: JANUARY });
  check(keys, {
    'workshopul e joi 4 după prânz?': 'orion/workshop', // on Thursday, 21 January
    'workshopul e joi 11 fără un sfert?': 'orion/workshop',
    'is the workshop thursday 11 until 1?': 'orion/workshop',
    'is the workshop thursday 11 after lunch?': 'orion/workshop',
    'is the workshop thursday 11 for 2 hours?': 'orion/workshop',
    'workshopul e joi 11\u201313?': 'orion/workshop', // some phones put this dash in
    'workshopul e joi sau vineri 29?': 'orion/workshop',
    'is the workshop thursday or friday 29th?': 'orion/workshop',
    'workshopul e mâine sau luni 25?': 'orion/workshop',
    // A number that is surely a date counts before the weekday.
    's-a mutat workshopul de vineri 10 pe 21?': 'orion/workshop',
    'was the friday 10 workshop moved to the 21st?': 'orion/workshop',
    'workshopul e vineri 10 sau pe 21?': 'orion/workshop',
    'examenul la fizica de luni 9 e pe 28?': 'fizica/exam',
  }, '2027-01-20');
});

const FIRM = `add delta/lansare
when: 09.02 11:00
where: Meeting room B

add delta/meeting
when: 20.01 15:00
where: Room 5

add chirie/plata
kind: deadline
when: 05.01

add chimie/laborator
when: every wed 10:00-12:00 (201)
when: every wed 14:00-16:00 (202)
where: Lab 3

add istorie/eseu
kind: deadline
when: 12.01

add istorie/curs
when: every fri 10:00
where: laborator

add server/mentenanta
when: tbd

add audit/vizita
when: 18.01 09:00

add concedii
kind: rule
text: Cererile se trimit cu doua saptamani inainte.

add suport/contact
text: Scrieti la suport@example.org.`;

test('questions: the thing can be said with a verb, or by who does it', () => {
  check(setup({ text: FIRM }).keys, {
    'cand se lanseaza delta': 'delta/lansare',
    'ce eseuri avem': 'istorie/eseu',
    'pana cand trebuie platit proprietarul': 'chirie/plata',
    'when is the auditor coming': 'audit/vizita',
    'vine cineva sa ne verifice?': 'audit/vizita',
    'when is the launch': 'delta/lansare',
    'cand platim laboratorul': 'chimie/laborator', // the thing that is named, and not every payment
    'cat e platoul de prajituri': '?', // starts like "plata" and is another word
    'cand se serveste masa': '?', // "server" is an English word, and "servește" no form of it
    'ma aude cineva?': '?', // not "audit"
    'where do visitors sign in': '?', // a visitor is not a visit
  });
});

test('questions: a verb before the thing is not taken for its name', () => {
  check(setup({ text: FIRM }).keys, {
    'cand scriem eseul': 'istorie/eseu',
    'ce trebuie sa contina eseul?': 'istorie/eseu',
    'cand predam eseul': 'istorie/eseu',
    'ce e de predat la istorie': 'istorie/eseu',
    'when do we finish essay': 'istorie/eseu',
    'mate eseu cand': '! istorie/eseu', // the usual name of a subject still is one
    'when is the biology essay due': '! istorie/eseu',
  });
});

test('questions: whom to write to, and time off, are asked without a name', () => {
  check(setup({ text: FIRM }).keys, {
    'who do i call if the laptop breaks': 'suport/contact',
    'cui scriu daca nu merge imprimanta?': 'suport/contact',
    "my laptop won't start, how do I reach someone?": 'suport/contact',
    'cand e eseul si cui scriu daca intarzii?': 'istorie/eseu, suport/contact',
    'cu cine vorbesc despre chirie': '! chirie/plata', // the subject comes first
    'cum cer liber de la serviciu': 'concedii',
    'how do I ask for time off': 'concedii',
  });
});

test('questions: what stands at the start of a line of words is read whole: a place, a group, an event', () => {
  check(setup({ text: FIRM }).keys, {
    "what's going on in Meeting room B?": 'delta/lansare', // and not the meeting
    'ce e in lab 3 miercuri 13 ianuarie': 'chimie/laborator',
    'is the delta meeting in Meeting room B': 'delta/meeting', // it is somewhere else, and the answer says where
    'ce are delta in meeting room b': 'delta/lansare',
    'cand e laborator la chimie': 'chimie/laborator', // also the only word of a place
    'la ce ora are laborator grupa 202': 'chimie/laborator',
    'ce evenimente sunt pe 18 ianuarie': 'audit/vizita',
  });
  assert.match(setup({ text: FIRM }).ask('la ce ora are laborator grupa 202'), /14:00-16:00 \(grupa 202\), următoarea dată pe 6 ianuarie 2027\n/);
});

test('questions: a place or a thing that is not saved is told before what is only close', () => {
  const { keys, ask } = setup({ text: `${FIRM}\n\nadd biblioteca/program\nkind: rule\ntext: Zilnic.\n\nadd istorie/test\nwhen: 14.01\nwhere: Lab 3, etaj 2` });
  check(keys, {
    'cand e testul in lab 3': 'istorie/test', // its place is written in full
    'cand e lansarea in Room 5?': '! delta/lansare', // which is in another room
    'cand e sedinta in Room 5': 'delta/meeting',
    'programul la lab 3': '! biblioteca/program',
    'programul conferintei': '! biblioteca/program',
    'when is the exam schedule': '! biblioteca/program',
    'programul bibliotecii': 'biblioteca/program',
  });
  assert.match(ask('programul conferintei'), /^Nu am nimic salvat despre conferință\. Ce știu despre program:/);
  check(setup({ text: ['biblioteca', 'Conferința Sigma'].map((name) => `add ${name}/program\ntext: x`).join('\n\n') }).keys, { 'programul conferintei': 'conferinta-sigma/program' });
  check(setup({ text: 'add parcare\ntext: x\n\nadd tipografie/comanda\ntext: x' }).keys, { 'in order to get a parking card, where do I go?': 'parcare', 'where is the order': 'tipografie/comanda' });
  assert.equal(ask('ce e la concurs?'), 'Nu am nimic salvat despre concurs.');
  assert.match(ask('programul la lab 3'), /^Nu am nimic salvat despre Lab 3\. Ce știu despre program:/);
  // A Romanian word that is like an English one is said as it was typed.
  for (const [text, said] of [['când e lectura?', '"lectura"'], ['când e câmpul?', '"câmpul"'], ['când e training-ul?', 'training'], ['când e tabăra?', 'tabără'], ['when is the lecture?', 'lecture']]) assert.match(setup({ text: 'add parcare\ntext: x' }).ask(text), new RegExp(`(?:despre|about) ${said}\\.`), text);
});

test('questions: an entry whose name has that of another in it is found by its own', () => {
  const { keys } = setup({ text: 'add excursie\nwhen: 25.01 10:00\n\nadd inscriere excursie\nkind: deadline\nwhen: 12.01\n\nadd exam session\nwhen: 18.01 - 05.02\n\nadd exam session registration\nkind: deadline\nwhen: 12.01\n\nadd comitet/sedinta\nwhen: 13.01 18:00\n\nadd atlas\nkind: rule\ntext: x\n\nadd raport atlas\nkind: deadline\nwhen: 14.01\n\nadd atlas demo\nwhen: 15.01 14:00\n\nadd launch\nwhen: 16.01 10:00\n\nadd launch party\nwhen: 16.01 18:00\n\nadd orar\nkind: rule\ntext: x\n\nadd casa/program\nkind: rule\ntext: x' });
  check(keys, {
    'pana cand ma inscriu la excursie?': 'inscriere-excursie',
    'when is the registration for the trip?': 'inscriere-excursie',
    'cand e excursia si inscrierea?': 'inscriere-excursie, excursie',
    'cand e excursia?': 'excursie', // and no other trip
    'when is the launch?': 'launch',
    'when is the registration for the exam session?': 'exam-session-registration',
    'when is the exam session?': 'exam-session',
    // Nothing has both names, and what other meetings there are is no answer.
    'cand e sedinta pentru excursie?': '! excursie',
    'when is the meeting about the trip?': '! excursie',
    'when is the trip meeting?': '! excursie',
    'cand are atlas sedinta?': '! atlas',
    'ce raport e pentru atlas?': 'raport-atlas',
    'what is the meeting schedule?': 'comitet/sedinta, orar, casa/program',
    'orarul sedintelor': 'comitet/sedinta, orar, casa/program',
    'cand e excursia si orarul?': 'excursie, orar', // both are saved
    'cand e sedinta comitetului si excursia?': 'comitet/sedinta, excursie',
  });
});

test('questions: "which events" is about all that takes place, also when something is called so', () => {
  const events = 'add cor/repetitie\nwhen: every tue 18:00\n\nadd nova/review\nwhen: 07.12 10:00\nwhen: 18.01 10:00\n\nadd cor/concert\nwhen: 23.12 18:00\n\nadd atlas/meeting\nwhen: 14.01 10:00\n\nadd atlas/raport\nkind: deadline\nwhen: 15.01\n\nadd curte/reguli\nkind: rule\ntext: Evenimentele se anunta la secretariat.\n\nadd cor/note\ntext: x';
  for (const called of ['nova/eveniment', 'eveniment']) {
    const { keys } = setup({ text: `${events}\n\nadd ${called}\nwhen: 28.01 10:00` });
    check(keys, { 'what events are there on Wednesday?': 'cor/concert', 'what events are there at school on Wednesday?': 'cor/concert', 'what events are confirmed for Wednesday?': 'cor/concert', 'e vreun eveniment miercuri?': 'cor/concert', 'ce evenimente sunt?': `${called}, cor/concert, atlas/meeting, nova/review, cor/repetitie`, 'when is the event?': called }); // the weekly ones last
    check(keys, { 'ce evenimente sunt in ianuarie?': `${called}, atlas/meeting, atlas/raport, nova/review, cor/repetitie` });
  }
  check(setup({ text: events }).keys, { 'what events are there on Wednesday?': 'cor/concert', 'what events are there?': 'cor/concert, atlas/meeting, nova/review, cor/repetitie', 'ce evenimente sunt vineri 15 ianuarie?': 'atlas/raport', 'ce evenimente are corul?': 'cor/concert, cor/repetitie, cor/note' });
  check(setup({ text: `${events}\n\nadd evenimente\nurl: https://example.org/evenimente` }).keys, { 'ce evenimente sunt?': 'evenimente' }); // the list of them
  const hall = setup({ text: `${events}\n\nadd sala/inchiriere evenimente\ntext: 200 lei pe seara.` }).keys; // which is none
  check(hall, { 'ce evenimente sunt?': 'cor/concert, atlas/meeting, nova/review, cor/repetitie, sala/inchiriere-evenimente', 'ce evenimente sunt pe 23?': 'cor/concert, sala/inchiriere-evenimente' });
});

test('questions: the number of a room can have a full stop in it', () => {
  const { keys } = setup({ text: 'add atlas/meeting\nwhen: 21.12 10:00\nwhere: Sala 2.10\n\nadd nova/meeting\nwhen: 22.12 10:00 (101)\nwhere: Sala 2' });
  check(keys, {
    'ce e in sala 2.10?': 'atlas/meeting',
    'what is in room 2.10?': 'atlas/meeting',
    'ce e in sala 2.11?': '?',
    'what is in room 2.101?': '?', // and no group
    'ce e in sala 2 pe 22.12?': 'nova/meeting',
  });
  const others = setup({ text: 'add orion/meeting\nwhen: 21.12 10:00\nwhere: Etaj 2, camera 2.12\n\nadd delta/lab\nwhen: 22.12 12:00\nwhere: Lab 10.01\n\nadd nova/lab\nwhen: 10.01 10:00\nwhere: Lab 5' });
  check(others.keys, { 'ce e in camera 2.12?': 'orion/meeting', 'what is in lab 10.01?': 'delta/lab', 'lab pe 10.01': 'nova/lab', 'lab 11.01': '!' }); // the last one is no room here
});

test('questions: "the second report" is the report number 2', () => {
  check(setup({ text: OFFICE }).keys, {
    'cand e al doilea raport nova': 'nova/report-2',
    'when is the first nova report due': 'nova/report-1',
    'when are the nova reports due': 'nova/report-1, nova/report-2',
  });
});

test('questions: "when do we meet" asks for a meeting', () => {
  check(setup({ text: OFFICE }).keys, { 'cand ne vedem pt nova': 'nova/meeting', 'where do we meet?': 'nova/meeting', 'when do we meet on the 12th': 'nova/meeting' });
  check(setup({ text: 'add picnic\ntext: Ana takes the orders.' }).keys, { 'where do we meet?': '?' });
});

test('questions: two questions in one message get an answer each', () => {
  const { keys, ask } = setup({ text: OFFICE });
  check(keys, {
    'cand e examenul la chimie si unde e picnicul?': 'chimie/examen, picnic',
    'when is the nova meeting and when is the second report due?': 'nova/meeting, nova/report-2',
    'when is the picnic? where is the chemistry exam?': 'picnic, chimie/examen',
    'cand e examenul la chimie si la geografie': 'chimie/examen',
    'cand e picnicul? si examenul la chimie': 'picnic, chimie/examen', // the last question mark is often left out
    'Where is the picnic? When is the chemistry exam': 'picnic, chimie/examen',
    'cand e picnicul? examenul la chimie': 'picnic, chimie/examen',
  });
  check(setup().keys, { 'unde e cursul de algebra si cand e examenul?': '! algebra/curs, algebra/examen' }); // and not the one at fizica
  assert.equal(ask('cand e concursul? '.repeat(9)).split('Nu am nimic salvat').length - 1, 4); // and no more, so that a long message stays quick
  assert.match(ask('cand e picnicul si cand e concursul?'), /^Picnic\n[\s\S]+\n\nNu am nimic salvat despre concurs\.$/);
});

test('questions: what is told around a question is not asked', () => {
  const story = 'Buna! Ieri am fost la un concurs si am pierdut agenda. ';
  check(setup({ text: OFFICE }).keys, {
    [`${story}Cand e examenul la chimie?`]: 'chimie/examen',
    [`${story.repeat(12)}Cand e picnicul?`]: 'picnic', // the question is at the end of a long message
    'Tomorrow I sign the papers for the nova contract. By when do they need it?': 'nova/contract',
    'Cand e picnicul? Am pierdut agenda la examenul de chimie.': 'picnic',
    'Examenul a trecut. Cand e picnicul?': 'picnic',
  });
  const { ask } = setup({ text: FIRM });
  for (const question of ['Sunt in grupa 202. Cand am laborator?', 'cand e laboratorul? pt grupa 202']) assert.match(ask(question), /Când: în fiecare miercuri, 14:00-16:00 \(grupa 202\), următoarea dată pe 6 ianuarie 2027\n/, question);
  assert.doesNotMatch(ask('Sunt in grupa 202. Cand are 201 laborator?'), /grupa 202/);
});

test('questions: who and how much is said to be missing when an entry does not say it', () => {
  const { keys, ask } = setup({ text: OFFICE });
  check(keys, { 'cine tine examenul la chimie': '! chimie/examen', 'how much is the course of geography': '! geography/course', 'who takes the orders for the picnic': 'picnic' });
  assert.equal(ask('cat costa cursul de geografie').split(' Ce ')[0], 'Prețul nu e salvat.');
  assert.match(ask('cine tine examenul la chimie'), /^Numele nu e salvat\. Ce știu despre Chimie:/);
});

test('questions: when a fee is due, or where the prices are, is no question about how much', () => {
  const { keys, ask } = setup({ text: 'add taxa scolarizare\nkind: deadline\nwhen: 15.01\n\nadd price list\nurl: https://example.org/prices' });
  check(keys, {
    'pana cand se plateste taxa de scolarizare?': 'taxa-scolarizare',
    'where is the price list?': 'price-list',
    'cat costa taxa de scolarizare?': '! taxa-scolarizare',
    'cat e taxa?': '! taxa-scolarizare',
    'what is the fee?': '! taxa-scolarizare',
    'cat timp mai am pentru taxa de scolarizare?': 'taxa-scolarizare',
    'what is the fee deadline?': 'taxa-scolarizare',
    "what's the price list?": 'price-list',
  });
  assert.match(ask('cat e taxa?'), /^Prețul nu e salvat\.\n\nTaxa scolarizare\n/);
});

test('questions: a word that only looks like a price, and what one does to a thing, are not asked for', () => {
  const { keys, ask } = setup();
  assert.match(ask('ce costum trebuie la workshop'), /^Nu am nimic salvat despre "costum"\. Ce știu despre workshop:\n/);
  check(keys, {
    'cat costa workshopul': '! la/workshop',
    'cum ajung cu taxiul la workshop': 'la/workshop',
    'how pretty is the room of the workshop': 'la/workshop',
    'when can we visit the secretariat': 'secretariat/program',
    'how to request the invoice form': 'invoices/form',
    'where do I report a problem': '?',
    'when is the report due': 'atlas/report-2',
  });
});

test('questions: what lasts several days is found on each of them', () => {
  const { keys, ask } = setup({ text: 'add conferinta\nwhen: 3-5 feb 09:00-17:00\n\nadd vacanta\nwhen: 14.12 - 03.01\n\nadd curs\nwhen: 04.02 08:00' });
  check(keys, { 'ce e pe 4 februarie': 'curs, conferinta', 'ce e pe 5 februarie': 'conferinta', 'ce e pe 6 februarie': '!', 'ce e maine': 'vacanta', 'whats on tmrw': 'vacanta' });
  assert.match(ask('cand e conferinta'), /^Conferință\nCând: 3-5 februarie 2027, 09:00-17:00\n/);
  assert.match(ask('cand e vacanta'), /^Vacanță\n/); // it has begun, and is not past
  assert.match(ask('cand e vacanta', '2027-01-04'), /^Vacanță \(a trecut\)\n/);
});

test('questions: the start of a name is enough only when it is all that was asked', () => {
  check(setup({ text: OFFICE }).keys, { geogr: 'geography/course', 'where is the pic of the building': '?' });
});

test('questions: a time that is only told is not the one that is asked about', () => {
  const { keys, ask } = setup({ text: 'add atlas/meeting\nwhen: 09.12 10:00\nwhen: 21.12 10:00\n\nadd atlas/report\nkind: deadline\nwhen: 15.01\n\nadd orion/trip\nwhen: 10.12 10:00' });
  assert.match(ask('I missed the meeting last week, when is the next one?', '2026-12-16'), /^Atlas: meeting\nWhen: Monday, 21 December, 10:00\n/);
  assert.match(ask('am lipsit saptamana trecuta, cand e urmatoarea sedinta?', '2026-12-16'), /^Atlas: meeting\nCând: luni, 21 decembrie, ora 10:00\n/);
  assert.match(ask('when was the meeting last week?', '2026-12-16'), /^Atlas: meeting \(past\)\nWhen: Wednesday, 9 December, 10:00\n/);
  check(keys, { 'I was away last week. When do I get the key?': '?', 'I was away last week. What was on?': 'atlas/meeting, orion/trip' }, '2026-12-16');
  check(keys, {
    'pana cand trebuie predat raportul pe luna trecuta?': 'atlas/report',
    "when is last month's report due?": 'atlas/report',
    'raportul de luna trecuta': '! atlas/report', // "of last month" can also be when it was, so both are told
  }, '2027-01-11');
});

test('questions: a time that has passed is shown when the question is about the past, and not for every "last" or "did"', () => {
  const { ask } = setup({ text: 'add chimie/laborator\nwhen: 14.12 10:00\nwhen: 11.01 10:00' });
  for (const question of ['when is the last chemistry lab?', 'was the chemistry lab moved?', 'did the chemistry lab move?']) assert.match(ask(question, '2026-12-22'), /\nWhen: Monday, 11 January 2027, 10:00\n/, question);
  for (const question of ['cand e ultimul laborator de chimie?', 'a fost mutat laboratorul de chimie?']) assert.match(ask(question, '2026-12-22'), /\nCând: luni, 11 ianuarie 2027, ora 10:00\n/, question);
  assert.match(ask('cand am avut laborator la chimie?', '2026-12-22'), /\nCând:\n- luni, 14 decembrie, ora 10:00\n- luni, 11 ianuarie 2027, ora 10:00\n/);
});

test('questions: what is called just what is asked for is among those that are shown', () => {
  const hours = ['secretariat', 'casierie', 'decanat', 'biblioteca', 'camin'].map((name, n) => `add ${name}/program\nwhen: every ${['mon', 'tue', 'wed', 'thu', 'fri'][n]} 10:00-12:00`);
  const { keys } = setup({ text: ['add orar\nurl: https://example.org/orar', ...hours, 'add piscina/program\nwhen: 28.01 10:00'].join('\n\n') });
  for (const [question, first] of Object.entries({ 'unde e orarul?': /^orar, /, 'unde gasesc orarul facultatii?': /^! orar, /, 'where is the timetable?': /^orar, / })) assert.match(keys(question), first, question);
  assert.match(keys('unde e orarul?'), /piscina\/program$/); // and then the one that takes place once
});

test('questions: what has no day is shown for any day, and what is on another day after it is said so', () => {
  const { keys } = setup({ text: 'add program\ntext: Vecernie sambata la 18.\n\nadd birou/program\nwhen: every tue 10:00-12:00\n\nadd sedinta\nwhen: 11.02 19:00\n\nadd bloc B/sedinta\nwhen: 18.02 18:00' });
  check(keys, {
    'care e programul duminica?': 'program',
    'what is the schedule on tuesday?': 'birou/program, program',
    'e sedinta saptamana asta?': '! sedinta, bloc-b/sedinta',
    'e sedinta pe 11 februarie?': 'sedinta',
  }, '2027-02-02');
});

test('questions: a name that only looks like a usual word is no usual word', () => {
  const { keys } = setup({ text: 'add harta\nurl: https://example.org/harta\n\nadd cazare/acte\nkind: deadline\nwhen: 05.01\n\nadd taxi\ntext: Taxi Verde.\n\nadd parcare/taxa\nkind: deadline\nwhen: 05.01\n\nadd cursa\nwhen: 20.12 10:00\n\nadd prim ajutor/curs\nwhen: 21.12 17:00' });
  check(keys, { 'unde e harta?': 'harta', 'cum chem un taxi?': 'taxi', 'cand e cursa?': 'cursa' });
});

test('questions: "session" after another thing is no name of its own', () => {
  const { keys } = setup({ text: 'add sesiune\nwhen: 18.01 - 07.02\n\nadd fizica/laborator\nwhen: every thu 10:00\n\nadd algebra/examen\nwhen: 21.01\n\nadd volei/antrenament\nwhen: every tue 18:00' });
  check(keys, {
    'when is the lab session?': 'fizica/laborator',
    'when is the next training session?': 'volei/antrenament',
    'when is the exam session?': 'sesiune', // of which there is one here
    'cand e sesiunea de examene?': 'sesiune',
    'when is the session?': 'sesiune',
    'when is the exam?': 'algebra/examen',
  });
});

test('questions: "until" and "by" are read with the words that stand after them, whatever the texts say', () => {
  const { keys } = setup({ text: 'add atlas/report\nkind: deadline\nwhen: 21.12\n\nadd orion/report\nkind: deadline\nwhen: 29.12\n\nadd library\ntext: Open until 20:00 on weekdays.' });
  check(keys, {
    'what is due until 23 december?': 'atlas/report',
    'what deadlines are there until 30 December?': 'atlas/report, orion/report',
    'what is due by the 30th of December?': 'atlas/report, orion/report',
    'what is due by next tuesday?': 'atlas/report', // 22 December
  });
});

test('questions: a word that is in the text of what is found is not said to be missing', () => {
  const { keys, ask } = setup({ text: 'add sedinta\nwhen: 11.01 18:30\ntext: Bugetul pe anul nou.\n\nadd tineret/intalnire\nwhen: 21.12 19:00\n\nadd excursie\nwhen: 25.01 10:00\n\nadd inscriere excursie\nkind: deadline\nwhen: 12.01\n\nadd curs/inscriere\nkind: deadline\nwhen: 05.02\n\nadd lift/regulament\ntext: Patru persoane.\n\nadd office/rules\ntext: No smoking.' });
  check(keys, {
    'cand e sedinta de buget?': 'sedinta',
    'cand e sedinta de proiect?': '! tineret/intalnire, sedinta',
    'cand e inscrierea la excursie?': 'inscriere-excursie', // both things are in its name
  });
  assert.match(ask('care e regulamentul la piscina?'), /^Nu am nimic salvat despre "piscina"\. Ce știu despre regulament:/); // and "rules" is not named beside it
});

test('questions: a word for a moment of the day is looked up when the question asks when', () => {
  const { keys } = setup({ text: 'add liturghie de dimineata\nwhen: every sun 07:30\n\nadd seara de film\nwhen: 20.12 19:00' });
  check(keys, { 'cand e cea de dimineata?': 'liturghie-de-dimineata', 'cand e seara?': 'seara-de-film', 'buna dimineata': '?' });
});

test('questions: an everyday verb is not the thing that is written like it', () => {
  const { keys } = setup({ text: 'add atlas/prezentare\nwhen: 14.01 10:00\n\nadd office/address\ntext: 5 Long Street.\n\nadd departament\ntext: Etajul 2.' });
  check(keys, {
    'cand putem prezenta?': 'atlas/prezentare',
    'cui ma pot adresa?': '?',
    'care e adresa?': 'office/address',
    'e departe?': '?',
  });
});
