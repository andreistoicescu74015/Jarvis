// What people write in their own words, with what Jarvis has to make of it. The messages and what they are about are
// invented. For a change the answer of the language model is a recorded one, so this checks what the code does with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { createRegistry } from '../src/core/registry.js';
import { createStore } from '../src/store/index.js';
import { SETS, whole } from './fixtures/plain-words.js';

/** A bot that has what the messages of a set are about. */
async function setup(t, { now, weeks, base }) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${now}T12:00`) });
  const store = createStore();
  t.after(() => store.close());
  let answer;
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ask: async () => whole(answer) });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text, sender, level: 'private', chatId: sender })) ?? '');
  for (const message of [weeks, ...base.map((statements) => `save\n${statements}`)]) {
    await say(`jarvis ${message}`);
    assert.match(await say('jarvis yes'), /^Saved/);
  }
  return { kb: store.kb, say, answers: (next) => (answer = next) };
}

for (const [n, set] of SETS.entries()) {
  test(`plain words: changes, set ${n + 1}`, async (t) => {
    const { say, answers } = await setup(t, set);
    for (const { message, answer, statements, asks = [] } of set.changes) {
      answers(answer);
      const reply = await say(`jarvis save ${message}`);
      const asked = /^(?:Check this first|Verifică întâi|I need to know this first|Am nevoie să știu întâi):\n((?:- .*\n?)+)/.exec(reply)?.[1].trim().split('\n').map((l) => l.slice(2)) ?? [];
      const [, made] = (await say('jarvis no')).split('jarvis save\n'); // "no" shows the statements, to be corrected
      assert.deepEqual({ message, statements: made, asks: asked }, { message, statements, asks });
    }
  });

  test(`plain words: questions, set ${n + 1}`, async (t) => {
    const { kb, say } = await setup(t, set);
    const names = new Set(kb.heads().map((e) => toPlain(kb.node(e.key).label)));
    for (const { message, finds, unknown = false } of set.questions) {
      const lines = (await say(`jarvis ${message}`, 'guest')).split('\n');
      const found = lines.map((l) => l.replace(/ (- (ANULAT|CANCELLED|NECONFIRMAT|NOT CONFIRMED)|\((a trecut|past)\))$/, '')).filter((l) => names.has(l));
      const isUnknown = /^(?:Nu am nimic salvat|Nothing is saved|Nu am înțeles|I did not understand|The [^.]+ (?:is|are) not saved\.|[^.]+ nu (?:e salvat[ăa]?|sunt salvate)\.)/.test(lines[0]);
      assert.deepEqual({ message, finds: found, unknown: isUnknown }, { message, finds, unknown });
    }
  });
}
