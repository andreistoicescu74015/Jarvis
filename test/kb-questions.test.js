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
    const says = /^(?:Nu am (?:nimic|niciun nume) salvat|Nothing is saved)/.test(out) ? '! ' : '';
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
    'e deschis secretariatul vineri': 'secretariat/program', // opening hours have no time of their own
    'biblioteca sambata': 'biblioteca/program',
    'programul de vineri': 'secretariat/program, biblioteca/program',
    'is the atlas meeting on friday': '! atlas/meeting',
    'sedinta vineri': '!',
  });
  assert.match(ask('is the atlas meeting on friday'), /^Nothing is saved about Atlas for 25 December\. What I know about Atlas:/);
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
    'unde se tine cursul de geografie?': 'geography/course',
    'when is the exam of the new teacher': '! profesor-nou/program', // the words in the other order
    'cand e instruirea despre inventar': 'stock/training',
  });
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
  assert.match(setup({ text: FIRM }).ask('la ce ora are laborator grupa 202'), /14:00-16:00 \(grupa 202\)\n/);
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
  assert.match(ask('programul la lab 3'), /^Nu am nimic salvat despre lab 3\. Ce știu despre program:/);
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
  check(setup().keys, { 'unde e cursul de algebra si cand e examenul?': 'algebra/curs, algebra/examen' }); // and not the one at fizica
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
  for (const question of ['Sunt in grupa 202. Cand am laborator?', 'cand e laboratorul? pt grupa 202']) assert.match(ask(question), /Când: în fiecare miercuri, 14:00-16:00 \(grupa 202\)\n/, question);
  assert.doesNotMatch(ask('Sunt in grupa 202. Cand are 201 laborator?'), /grupa 202/);
});

test('questions: who and how much is said to be missing when an entry does not say it', () => {
  const { keys, ask } = setup({ text: OFFICE });
  check(keys, { 'cine tine examenul la chimie': '! chimie/examen', 'how much is the course of geography': '! geography/course', 'who takes the orders for the picnic': 'picnic' });
  assert.equal(ask('cat costa cursul de geografie').split(' Ce ')[0], 'Nu am nimic salvat despre preț.');
  assert.match(ask('cine tine examenul la chimie'), /^Nu am niciun nume salvat\. Ce știu despre Chimie:/);
});

test('questions: a word that only looks like a price, and what one does to a thing, are not asked for', () => {
  check(setup().keys, {
    'cat costa workshopul': '! la/workshop',
    'ce costum trebuie la workshop': 'la/workshop',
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
