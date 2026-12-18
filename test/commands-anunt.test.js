import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';
import { toPlain } from '../src/core/format.js';

function setup(opts = {}) {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { admins: ['boss'], store, ...opts });
  const say = async (text, sender = 'boss', over = {}) => toPlain(await handle({ text, sender, level: 'private', chatId: sender, ...over }));
  return { store, say };
}

test('anunt: preview, confirmation, undo', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunț\nadd mn/tema\nkind: deadline\ntext: Se trimite pe Moodle.'), /1\. Adaug la Tema MN[\s\S]*jarvis da/);
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('jarvis da!'), /Am salvat\./);
  assert.equal(store.kb.heads()[0].text, 'Se trimite pe Moodle.');
  assert.match(await say('jarvis anunt undo'), /Am anulat ultima salvare:\nadd mn\/tema/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('anunt: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('anunt\nadd mn/tema\ntext: unu\n doi', 'boss', { addressed: true }), /text: unu\n {3}doi/);
  store.close();
});

test('anunt: problems name the line, and nu drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt\nadd mn/tema\nloc: x\ntext: y'), /Nu am salvat nimic\n- rândul 2: nu există câmpul loc/);
  assert.equal(await say('jarvis da'), 'Nu ai niciun anunț de confirmat aici.');
  await say('jarvis anunt\nadd mn/tema\ntext: y');
  assert.match(await say('jarvis nu'), /Am renunțat/);
  assert.match(await say('jarvis nu'), /Nu ai niciun anunț/);
  assert.match(await say('jarvis anunt'), /jarvis man anunt/);
  store.close();
});

test('anunt: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis anunt\nadd mn/tema\ntext: x', 'jarvis anunt lista', 'jarvis anunt undo', 'jarvis da', 'jarvis nu']) {
    assert.match(await say(text, 'student'), /Not allowed: admins only/, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('anunt lista: entries with their numbers, one subject, one history', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt lista'), /Nu am niciun anunț/);
  await say('jarvis anunt\nadd mn/tema\ntext: prima\n\nadd tais/test\ntext: a doua');
  await say('jarvis da');
  await say('jarvis anunt\nfix #1\ntext: corect');
  await say('jarvis da');
  assert.match(await say('jarvis anunt lista'), /Anunțuri \(2\)\n- #2 tais\/test informație: a doua\n- #1 mn\/tema informație: corect/);
  assert.doesNotMatch(await say('jarvis anunt lista mn'), /tais/);
  assert.match(await say('jarvis anunt lista #1'), /Istoricul #1 mn\/tema\n- adăugat pe .+: prima\n- corectat pe .+: corect/);
  assert.match(await say('jarvis anunt lista #9'), /Nu există #9/);
  store.close();
});

test('anunt lista: a long list shows the newest', async () => {
  const { store, say } = setup();
  await say(`jarvis anunt\n${Array.from({ length: 25 }, (_, n) => `add s${n}/info\ntext: t${n}`).join('\n\n')}`);
  assert.match(await say('jarvis da'), /25 schimbări/);
  const out = await say('jarvis anunt lista');
  assert.match(out, /Cele mai noi 20/);
  assert.match(out, /- #25 /);
  assert.doesNotMatch(out, /- #5 /);
  store.close();
});

test('anunt saptamani: sets the teaching weeks, and refuses what cannot be a calendar', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt saptamani'), /Nu știu săptămânile/);
  assert.match(await say('jarvis anunt saptamani 28.09.2026 14 21.12.2026-10.01.2027'), /săptămâna 13 \(11-17 ianuarie/);
  assert.equal(store.kb.weeks().length, 14);
  for (const bad of ['29.09.2026 14', '28.09.2026', '28.09.2026 99', '28.09.2026 14 10.01.2027-21.12.2026', 'x 14']) {
    assert.match(await say(`jarvis anunt saptamani ${bad}`), /Prima zi trebuie să fie luni/, bad);
  }
  assert.equal(store.kb.weeks().length, 14);
  store.close();
});
