import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { buildWeeks } from '../src/kb/calendar.js';
import { createEditor } from '../src/kb/edit.js';
import { answer } from '../src/kb/answer.js';
import { toPlain } from '../src/core/format.js';

const TODAY = '2026-12-18'; // a Friday, in week 12; the holidays are 21.12 - 10.01

const BASE = `add mn/colocviu
when: week 13-14
where: la laborator
points: 10
text: Echipe de maxim doi studenti.

add mn/curs
when: every thu 10:00-12:00
where: AN030

add mn/tema
kind: deadline
when: 19.11 23:59

add tais/test-2
when: 20.11 14:00
where: A02 LEU

add tais/test-3
when: week 13-14
certainty: tentative

add poo/test
when: 12.01 12:00 (321, 323)
when: 12.01 13:30 (322)

add poo/proiect
kind: deadline
when: 17.01 23:59

add cel/regula
text: Nu intrati la laborator cu mai mult de 10 minute intarziere.

add drive
url: Drive anul 2 = https://example.org/anul_2

add mn/laborator
for: 322/1
text: Subgrupa recupereaza laboratorul.
until: 10.01

alias mn
to: metode numerice`;

function setup(text = BASE) {
  const { kb } = createStore();
  kb.setWeeks(buildWeeks('2026-09-28', 14, [{ from: '2026-12-21', to: '2027-01-10' }]));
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

test('answer: one subject and one kind of thing, in the words students use', () => {
  const { ask, titles } = setup();
  for (const q of ['cand e colocviul la mn', 'Când e colocviul la metode numerice?', 'colocviu MN', 'COLOCVIUL LA MN???']) {
    assert.deepEqual(titles(q), ['Colocviu MN'], q);
  }
  const out = ask('cand e colocviul la mn');
  assert.match(out, /Când: săptămânile 13-14 \(11-24 ianuarie 2027\)/);
  assert.match(out, /Unde: la laborator/);
  assert.match(out, /Punctaj: 10/);
  assert.match(out, /anunțat pe /);
  assert.match(ask('unde se tine cursul de mn'), /în fiecare joi, 10:00-12:00\nUnde: AN030/);
});

test('answer: "testul 2" is one test, "testele" are all of them, and past ones only show when nothing else is left', () => {
  const { titles, ask } = setup();
  assert.deepEqual(titles('testul 2 la tais'), ['Test 2 TAIS (a trecut)']);
  assert.deepEqual(titles('testele la tais'), ['Test 3 TAIS']);
  assert.match(ask('testul 3 la tais'), /neconfirmat/);
});

test('answer: says what it does not know before showing what is close', () => {
  const { ask } = setup();
  assert.match(ask('cand e examenul la tais'), /^Nu am nimic anunțat despre examen\. Ce știu despre TAIS:\n\nTest 3 TAIS/);
  assert.match(ask('testul 5 la tais'), /^Nu am nimic anunțat despre test 5\./);
});

test('answer: a group sees its own times and what is meant for it', () => {
  const { ask, titles } = setup();
  const out = ask('cand am test la poo? grupa 322');
  assert.match(out, /13:30/);
  assert.doesNotMatch(out, /12:00/);
  assert.match(ask('test poo 321/2'), /12:00/); // a half of a group has the times of the group
  assert.deepEqual(titles('laborator mn 322/1'), ['Laborator MN']);
  assert.deepEqual(titles('laborator mn 322'), ['Laborator MN']); // and the group has to know about its halves
  assert.ok(!titles('laborator mn 321').includes('Laborator MN'));
});

test('answer: a day or a week, by name and by number', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('ce avem in saptamana 13').slice(0, 5).sort(), ['Colocviu MN', 'Curs MN', 'Proiect POO', 'Test 3 TAIS', 'Test POO']);
  assert.equal(ask('ce e maine'), 'Nu am nimic anunțat pentru 19 decembrie.');
  assert.deepEqual(titles('ce avem maine', '2027-01-11'), ['Colocviu MN', 'Test 3 TAIS', 'Test POO']);
  assert.deepEqual(titles('ce e joi', '2027-01-11').sort(), ['Colocviu MN', 'Curs MN', 'Test 3 TAIS']);
  assert.equal(ask('ce avem joi la mn'), 'Nu am nimic anunțat despre MN pentru 24 decembrie.'); // no course in the holidays
  assert.equal(ask('saptamana viitoare'), 'Nu am nimic anunțat pentru 21-27 decembrie.');
});

test('answer: deadlines, links and free text', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('ce deadline-uri am'), ['Proiect POO']);
  assert.match(ask('ai cumva linkul de la drive?'), /Drive anul 2: https:\/\/example\.org\/anul_2\n/);
  assert.deepEqual(titles('ce e la AN030'), ['Curs MN']);
});

test('answer: an acronym that is also a word counts only in capitals', () => {
  const { ask, titles } = setup();
  assert.deepEqual(titles('pot intarzia la laborator la CEL?'), ['Regula CEL']);
  assert.equal(ask('care este cel mai bun telefon'), undefined);
  assert.equal(ask('EXCEL'), undefined);
});

test('answer: nothing known, nothing said', () => {
  const { ask } = setup();
  for (const q of ['salut', 'ce mai faci', 'cat e ceasul', '???', '']) assert.equal(ask(q), undefined, q);
});

test('answer: a cancelled entry is shown as cancelled, a retired or expired one is not shown', () => {
  const { ask, save, titles } = setup();
  save('cancel poo/test\nnote: Se echivaleaza.');
  assert.match(ask('testul la poo'), /^Test POO - ANULAT\n[\s\S]*Se echivaleaza\./);
  save('retire poo/test');
  assert.deepEqual(titles('poo'), ['Proiect POO']);
  assert.equal(titles('recuperare laborator mn 322/1', '2027-01-11').includes('Laborator MN'), false); // after its `until`
});

test('answer: a subject with nothing of its own shows what it is linked to', () => {
  const { save, titles } = setup('add calendar\nurl: https://example.org/calendar\n\nadd program\ntext: x\n\nlink program\nto: calendar');
  assert.deepEqual(titles('program'), ['Program']);
  save('retire program');
  assert.deepEqual(titles('program'), ['Calendar']);
});

test('answer: many results are cut, with short texts; a single one is shown whole', () => {
  const long = 'cuvant '.repeat(80).trim();
  const { ask, titles } = setup(Array.from({ length: 7 }, (_, n) => `add s${n}/test\nwhen: 12.01\ntext: ${long}`).join('\n\n'));
  const out = ask('ce teste am');
  assert.equal(titles('ce teste am').length, 6); // five, and the line that says so
  assert.match(out, /Am arătat 5 din 7/);
  assert.match(out, /cuvant \[\.\.\.\]/);
  assert.ok(ask('testul la s3').includes(long));
});

test('answer: what an admin wrote cannot inject formatting', () => {
  const { kb } = setup('add mn/info\ntext: *atentie* _acum_');
  assert.match(answer('mn', kb, { today: TODAY }), /\*\u200batentie\*\u200b/);
});
