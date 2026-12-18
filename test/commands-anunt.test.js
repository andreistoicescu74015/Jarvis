import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';
import { toPlain } from '../src/core/format.js';

function setup(opts = {}) {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ...opts });
  const say = async (text, sender = 'boss', over = {}) => toPlain(await handle({ text, sender, level: 'private', chatId: sender, ...over }));
  return { store, say };
}

test('anunt: preview, confirmation, question, undo', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunț\nadd atlas/invoice\nkind: deadline\ntext: Sent by email.'), /1\. Adaug la Invoice Atlas[\s\S]*jarvis da/);
  assert.doesNotMatch(await say('jarvis atlas invoice', 'guest'), /email/);
  assert.match(await say('jarvis da!'), /Am salvat\./);
  assert.match(await say('jarvis where is the atlas invoice?', 'guest'), /Sent by email/);
  assert.match(await say('jarvis anunt undo'), /Am anulat ultima salvare:\nadd atlas\/invoice/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('anunt: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('anunt\nadd atlas/invoice\ntext: unu\n doi', 'boss', { addressed: true }), /text: unu\n {3}doi/);
  store.close();
});

test('anunt: problems name the line, and nu drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt\nadd atlas/invoice\nloc: x\ntext: y'), /Nu am salvat nimic\n- rândul 2: nu există câmpul loc/);
  assert.equal(await say('jarvis da'), 'Nu ai niciun anunț de confirmat aici.');
  await say('jarvis anunt\nadd atlas/invoice\ntext: y');
  assert.match(await say('jarvis nu'), /Am renunțat/);
  assert.match(await say('jarvis nu'), /Nu ai niciun anunț/);
  assert.match(await say('jarvis anunt'), /jarvis man anunt/);
  store.close();
});

test('anunt: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis anunt\nadd atlas/invoice\ntext: x', 'jarvis anunt lista', 'jarvis anunt undo', 'jarvis da', 'jarvis nu']) {
    assert.match(await say(text, 'guest'), /Not allowed: admins only/, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('anunt lista: entries with their numbers, one subject, one history', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt lista'), /Nu am niciun anunț/);
  await say('jarvis anunt\nadd atlas/invoice\ntext: prima\n\nadd orion/report\ntext: a doua');
  await say('jarvis da');
  await say('jarvis anunt\nfix #1\ntext: corect');
  await say('jarvis da');
  assert.match(await say('jarvis anunt lista'), /Anunțuri \(2\)\n- #2 orion\/report informație: a doua\n- #1 atlas\/invoice informație: corect/);
  assert.doesNotMatch(await say('jarvis anunt lista atlas'), /orion/);
  assert.match(await say('jarvis anunt lista #1'), /Istoricul #1 atlas\/invoice\n- adăugat pe .+: prima\n- corectat pe .+: corect/);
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

test('anunt saptamani: sets the numbered weeks, and refuses what cannot be a calendar', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis anunt saptamani'), /Nu am încă un calendar al săptămânilor/);
  assert.match(await say('jarvis anunt saptamani 05.10.2026 14 21.12.2026-03.01.2027'), /săptămâna 13 \(11-17 ianuarie/);
  assert.equal(store.kb.weeks().length, 14);
  for (const bad of ['06.10.2026 14', '05.10.2026', '05.10.2026 99', '05.10.2026 14 03.01.2027-21.12.2026', 'x 14']) {
    assert.match(await say(`jarvis anunt saptamani ${bad}`), /Prima zi trebuie să fie luni/, bad);
  }
  assert.equal(store.kb.weeks().length, 14);
  store.close();
});

test('questions: a Romanian sentence that starts like a command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis anunt\nadd files\nurl: Files = https://example.org/d');
  await say('jarvis da');
  for (const who of ['guest', 'boss']) {
    assert.match(await say('jarvis ai linkul pentru files?', who), /^Files: https:\/\/example\.org\/d$/m, who);
    assert.match(await say('jarvis da-mi linkul pentru files', who), /^Files: https:\/\/example\.org\/d$/m, who);
  }
  assert.match(await say('jarvis help', 'guest'), /Întreabă-mă despre anunțuri/);
  assert.match(await say('jarvis nu stiu ce sa fac', 'guest'), /Nu am găsit nimic despre asta în anunțuri/);
  assert.match(await say('jarvis ai'), /No AI provider|Natural-language|AI/i); // alone it is still the command
  store.close();
});

test('questions: the knowledge base answers before the AI is asked, the same in every chat', async () => {
  const calls = [];
  const ai = { translate: async ({ text }) => { calls.push(text); return { commands: [] }; } };
  const { store, say } = setup({ ai });
  await say('jarvis anunt\nadd atlas/invoice\ntext: By email.');
  await say('jarvis da');
  assert.match(await say('jarvis atlas invoice', 'guest'), /By email/);
  assert.deepEqual(calls, []);
  assert.match(await say('jarvis atlas invoice', 'guest', { level: 'group', chatId: 'g@g.us' }), /By email/);
  store.close();
});

test('questions: without anything recorded the bot answers as before', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis when is the atlas review', 'guest'), /didn't catch a command/);
  store.close();
});

test('questions: a private chat needs no "jarvis", and small talk gets no answer', async () => {
  const { store, say } = setup();
  const write = (text, sender = 'guest') => say(text, sender, { addressed: true, named: false });
  assert.match(await write('anunt\nadd atlas/invoice\ntext: By email.', 'boss'), /Adaug la Invoice Atlas/);
  assert.match(await write('da', 'boss'), /Am salvat/);
  assert.match(await write('how do I send the atlas invoice?'), /By email/);
  for (const text of ['ok', 'mersi mult', 'da', 'nu', 'salut']) assert.equal(await write(text), '', text);
  assert.match(await write('who waters the plants'), /Nu am găsit nimic despre asta/);
  assert.match(await write('plants?'), /\S/); // a question mark asks for an answer
  assert.match(await say('jarvis salut', 'guest'), /\S/); // and so does the name
  store.close();
});

test('questions: an automatic reply on the other phone does not start an endless conversation', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const { store, say } = setup();
  await say('jarvis anunt\nadd atlas/meeting\ntext: Room 2');
  await say('jarvis da');
  const away = 'I am in a meeting about atlas, back later.';
  const auto = () => say(away, 'guest', { addressed: true, named: false });
  assert.match(await auto(), /Room 2/);
  assert.equal(await auto(), '');
  t.mock.timers.tick(30_000);
  assert.equal(await auto(), ''); // the minute starts again with every repetition
  t.mock.timers.tick(61_000);
  assert.match(await auto(), /Room 2/);
  store.close();
});
