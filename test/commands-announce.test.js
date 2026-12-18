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

test('announce: preview, confirmation, question, undo', async () => {
  const { store, say } = setup();
  assert.match(await say('JARVIS Announce!\nadd atlas/invoice\nkind: deadline\ntext: Sent by email.'), /1\. Add to Invoice Atlas[\s\S]*jarvis yes/);
  assert.doesNotMatch(await say('jarvis atlas invoice', 'guest'), /email/);
  assert.match(await say('jarvis Yes!'), /Saved\./);
  assert.match(await say('jarvis where is the atlas invoice?', 'guest'), /Sent by email/);
  assert.match(await say('jarvis announce undo'), /Took back the last save:\nadd atlas\/invoice/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('announce: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('@jarvis announce\nadd atlas/invoice\ntext: unu\n doi'), /text: unu\n {3}doi/);
  store.close();
});

test('announce: problems name the line, and no drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis announce\nadd atlas/invoice\nloc: x\ntext: y'), /Nothing was saved\n- line 2: there is no field loc/);
  assert.equal(await say('jarvis yes'), 'You have no announcement to confirm here.');
  await say('jarvis announce\nadd atlas/invoice\ntext: y');
  assert.match(await say('jarvis no'), /Dropped/);
  assert.match(await say('jarvis no'), /You have no announcement/);
  assert.match(await say('jarvis announce'), /jarvis man announce/);
  store.close();
});

test('announce: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis announce\nadd atlas/invoice\ntext: x', 'jarvis announce list', 'jarvis announce undo', 'jarvis yes', 'jarvis no']) {
    assert.match(await say(text, 'guest'), /Not allowed: admins only/, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('announce list: entries with their numbers, one subject, one history', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis announce list'), /There are no announcements/);
  await say('jarvis announce\nadd atlas/invoice\ntext: prima\n\nadd orion/report\ntext: a doua');
  await say('jarvis yes');
  await say('jarvis announce\nfix #1\ntext: corect');
  await say('jarvis yes');
  assert.match(await say('jarvis announce list'), /Announcements \(2\)\n- #2 orion\/report info: a doua\n- #1 atlas\/invoice info: corect/);
  assert.doesNotMatch(await say('jarvis announce list atlas'), /orion/);
  assert.match(await say('jarvis announce list #1'), /History of #1 atlas\/invoice\n- added on .+: prima\n- fixed on .+: corect/);
  assert.match(await say('jarvis announce list #9'), /There is no #9/);
  store.close();
});

test('announce list: a long list shows the newest', async () => {
  const { store, say } = setup();
  await say(`jarvis announce\n${Array.from({ length: 25 }, (_, n) => `add s${n}/info\ntext: t${n}`).join('\n\n')}`);
  assert.match(await say('jarvis yes'), /25 changes/);
  const out = await say('jarvis announce list');
  assert.match(out, /The newest 20/);
  assert.match(out, /- #25 /);
  assert.doesNotMatch(out, /- #5 /);
  store.close();
});

test('announce weeks: sets the numbered weeks, and refuses what cannot be a calendar', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis announce weeks'), /The weeks are not numbered yet/);
  assert.match(await say('jarvis announce weeks 05.10.2026 14 21.12.2026-03.01.2027'), /week 13 \(11-17 January/);
  assert.equal(store.kb.weeks().length, 14);
  for (const bad of ['06.10.2026 14', '05.10.2026', '05.10.2026 99', '05.10.2026 14 03.01.2027-21.12.2026', 'x 14']) {
    assert.match(await say(`jarvis announce weeks ${bad}`), /The first day has to be a Monday/, bad);
  }
  assert.equal(store.kb.weeks().length, 14);
  store.close();
});

test('questions: a Romanian sentence that starts like a command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis announce\nadd files\nurl: Files = https://example.org/d');
  await say('jarvis yes');
  for (const who of ['guest', 'boss']) {
    assert.match(await say('jarvis ai linkul pentru files?', who), /^Files: https:\/\/example\.org\/d$/m, who);
    assert.match(await say('jarvis da-mi linkul pentru files', who), /^Files: https:\/\/example\.org\/d$/m, who);
  }
  assert.match(await say('jarvis help', 'guest'), /Ask me about the announcements/);
  assert.match(await say('jarvis nu stiu ce sa fac', 'guest'), /Nu am găsit nimic despre asta în anunțuri/);
  assert.match(await say('jarvis ai'), /No AI provider|Natural-language|AI/i); // alone it is still the command
  store.close();
});

test('questions: the knowledge base answers before the AI is asked, the same in every chat', async () => {
  const calls = [];
  const ai = { translate: async ({ text }) => { calls.push(text); return { commands: [] }; } };
  const { store, say } = setup({ ai });
  await say('jarvis announce\nadd atlas/invoice\ntext: By email.');
  await say('jarvis yes');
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

test('questions: small talk is answered only when it calls the bot', async () => {
  const { store, say } = setup();
  await say('jarvis announce\nadd atlas/invoice\ntext: By email.');
  assert.match(await say('jarvis da'), /Saved/); // the confirmation is accepted in Romanian too
  for (const text of ['how do I send the atlas invoice?', 'ok', 'da']) assert.equal(await say(text, 'guest'), '', text);
  assert.match(await say('Jarvis, how do I send the atlas invoice?', 'guest'), /By email/);
  assert.match(await say('jarvis who waters the plants', 'guest'), /I found nothing about that/);
  assert.match(await say('jarvis cine uda florile de la intrare', 'guest'), /Nu am găsit nimic despre asta/);
  store.close();
});
