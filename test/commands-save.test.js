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

test('save: preview, confirmation, question, undo', async () => {
  const { store, say } = setup();
  assert.match(await say('JARVIS Save!\nadd atlas/invoice\nkind: deadline\ntext: Sent by email.'), /1\. Add to Invoice Atlas[\s\S]*jarvis yes/);
  assert.doesNotMatch(await say('jarvis atlas invoice', 'guest'), /email/);
  assert.match(await say('jarvis Yes!'), /Saved\./);
  assert.match(await say('jarvis where is the atlas invoice?', 'guest'), /Sent by email/);
  assert.match(await say('jarvis undo'), /Took back the last save:\nadd atlas\/invoice/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('save: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('@jarvis save\nadd atlas/invoice\ntext: unu\n doi'), /text: unu\n {3}doi/);
  store.close();
});

test('save: problems name the line, and no drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis save\nadd atlas/invoice\nloc: x\ntext: y'), /Nothing was saved\n- line 2: there is no field loc/);
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here.');
  await say('jarvis save\nadd atlas/invoice\ntext: y');
  assert.match(await say('jarvis no'), /Dropped/);
  assert.match(await say('jarvis no'), /You have nothing to confirm/);
  assert.match(await say('jarvis save'), /jarvis man save/);
  store.close();
});

test('save: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis save\nadd atlas/invoice\ntext: x', 'jarvis list', 'jarvis undo', 'jarvis yes', 'jarvis no']) {
    assert.match(await say(text, 'guest'), /Not allowed: admins only/, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('list: entries with their numbers, one subject, one history', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis list'), /Nothing is saved yet/);
  await say('jarvis save\nadd atlas/invoice\ntext: prima\n\nadd orion/report\ntext: a doua');
  await say('jarvis yes');
  await say('jarvis save\nfix #1\ntext: corect');
  await say('jarvis yes');
  assert.match(await say('jarvis list'), /Saved \(2\)\n- #2 orion\/report info: a doua\n- #1 atlas\/invoice info: corect/);
  assert.doesNotMatch(await say('jarvis list atlas'), /orion/);
  assert.match(await say('jarvis list #1'), /History of #1 atlas\/invoice\n- added on .+: prima\n- fixed on .+: corect/);
  assert.match(await say('jarvis list #9'), /There is no #9/);
  store.close();
});

test('list: a long list shows the newest', async () => {
  const { store, say } = setup();
  await say(`jarvis save\n${Array.from({ length: 25 }, (_, n) => `add s${n}/info\ntext: t${n}`).join('\n\n')}`);
  assert.match(await say('jarvis yes'), /25 changes/);
  const out = await say('jarvis list');
  assert.match(out, /The newest 20/);
  assert.match(out, /- #25 /);
  assert.doesNotMatch(out, /- #5 /);
  store.close();
});

test('weeks: sets the numbered weeks, and refuses what cannot be a calendar', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis weeks'), /The weeks are not numbered yet/);
  assert.match(await say('jarvis weeks 05.10.2026 14 21.12.2026-03.01.2027'), /week 13 \(11-17 January/);
  assert.equal(store.kb.weeks().length, 14);
  for (const bad of ['06.10.2026 14', '05.10.2026', '05.10.2026 99', '05.10.2026 14 03.01.2027-21.12.2026']) {
    assert.match(await say(`jarvis weeks ${bad}`), /The first day has to be a Monday/, bad);
  }
  assert.equal(store.kb.weeks().length, 14);
  store.close();
});

test('questions: a Romanian sentence that starts like a command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd files\nurl: Files = https://example.org/d');
  await say('jarvis yes');
  for (const who of ['guest', 'boss']) {
    assert.match(await say('jarvis ai linkul pentru files?', who), /^Files: https:\/\/example\.org\/d$/m, who);
    assert.match(await say('jarvis da-mi linkul pentru files', who), /^Files: https:\/\/example\.org\/d$/m, who);
  }
  assert.match(await say('jarvis help', 'guest'), /Ask me what you need to know/);
  assert.match(await say('jarvis nu stiu ce sa fac', 'guest'), /Nu am găsit nimic despre asta/);
  store.close();
});

test('questions: a sentence that starts with a short command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/review\nkind: deadline\nwhen: week 13\ntext: Bring the plan.');
  await say('jarvis yes');
  for (const who of ['guest', 'boss']) {
    for (const text of ['jarvis list of atlas deadlines', 'jarvis weeks until the atlas review?', 'jarvis no idea when the atlas review is', 'jarvis undo what in the atlas review']) {
      assert.match(await say(text, who), /Bring the plan/, `${who}: ${text}`);
    }
    // "unde" is one letter away from `undo`, and "lista" from `list`.
    assert.match(await say('jarvis unde e cheia de la depozit', who), /Nu am găsit nimic despre asta/, who);
  }
  assert.doesNotMatch(await say('jarvis lista cheilor', 'guest'), /jarvis list/); // not theirs to run
  assert.match(await say('jarvis lst'), /Did you mean jarvis list/);
  store.close();
});

test('questions: the answer is the same in every chat', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/invoice\ntext: By email.');
  await say('jarvis yes');
  assert.match(await say('jarvis atlas invoice', 'guest'), /By email/);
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
  await say('jarvis save\nadd atlas/invoice\ntext: By email.');
  assert.match(await say('jarvis da'), /Saved/); // the confirmation is accepted in Romanian too
  for (const text of ['how do I send the atlas invoice?', 'ok', 'da']) assert.equal(await say(text, 'guest'), '', text);
  assert.match(await say('Jarvis, how do I send the atlas invoice?', 'guest'), /By email/);
  assert.match(await say('jarvis who waters the plants', 'guest'), /I found nothing about that/);
  assert.match(await say('jarvis cine uda florile de la intrare', 'guest'), /Nu am găsit nimic despre asta/);
  store.close();
});

/** A model that gives `drafts` one after the other, and remembers what it was asked. */
function fakeModel(...drafts) {
  const asked = [];
  const ask = async (question) => {
    asked.push(question);
    return drafts.shift();
  };
  return { ask, asked };
}
const NOTHING = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], to: [] };

test('plain words: become statements, are shown with them, and wait for yes', async () => {
  const { ask, asked } = fakeModel({ changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'Sent by *email*, see a_b.' }], questions: ['By when?'] });
  const { store, say } = setup({ ask });
  const out = await say('jarvis save the atlas invoices are sent by email');
  assert.match(out, /^1\. Add to Invoice Atlas[\s\S]*jarvis yes[\s\S]*I am not sure about this:\n- By when\?/);
  assert.ok(out.endsWith('send them after jarvis save:\nadd atlas/invoice\ntext: Sent by *email*, see a_b.')); // can be copied as it is
  assert.equal(asked[0].prompt, 'the atlas invoices are sent by email');
  assert.equal(store.kb.heads().length, 0);
  await say('jarvis yes');
  assert.equal(store.kb.heads()[0].text, 'Sent by *email*, see a_b.');
  store.close();
});

test('plain words: a question, a failure or a change that is not possible saves nothing', async () => {
  const { ask } = fakeModel({ changes: [], questions: ['Which meeting?'] }, undefined, { changes: [], questions: [] }, { changes: [{ ...NOTHING, verb: 'retire', target: '#9' }], questions: [] });
  const { store, say } = setup({ ask });
  assert.match(await say('jarvis save the meeting moves'), /^I am not sure about this:\n- Which meeting\?\nSend it again with the answer\. Nothing was saved\.$/);
  assert.match(await say('jarvis save the meeting moves'), /I could not turn that into a change.*jarvis man save/);
  assert.match(await say('jarvis save hello there'), /I could not turn that into a change/);
  assert.match(await say('jarvis save drop the meeting'), /There is no #9|there is no #9/);
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here.');
  store.close();
});

test('plain words: an answer that cannot be read is asked for once more', async () => {
  const bad = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', until: 'soon', text: 'x' }], questions: [] };
  const good = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'x' }], questions: [] };
  const { ask, asked } = fakeModel(bad, good, bad, bad, good);
  const { store, say } = setup({ ask });
  assert.match(await say('jarvis save the invoices'), /Add to Invoice Atlas/);
  assert.match(await say('jarvis save the invoices'), /I could not turn that into a change/);
  assert.equal(asked.length, 4);
  store.close();
});

test('plain words: statements, the other forms and people who are not admins never reach the model', async () => {
  const { ask, asked } = fakeModel();
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd atlas/invoice\ntext: x');
  for (const text of ['jarvis yes', 'jarvis list', 'jarvis weeks', 'jarvis undo', 'jarvis save cancel #7', 'jarvis when is the atlas meeting']) await say(text);
  assert.match(await say('jarvis save the meeting moves', 'guest'), /Not allowed: admins only/);
  assert.equal(asked.length, 0);
  store.close();
});

test('plain words: without a model they are read as statements', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis save the meeting moves'), /Nothing was saved\n- line 1: the is not a statement/);
  store.close();
});
