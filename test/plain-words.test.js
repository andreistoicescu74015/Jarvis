// What people write in their own words, with what Jarvis has to make of it. The messages and what they are about are
// invented. For a change the answer of the language model is a recorded one, so this checks what the code does with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commands } from '../src/commands/index.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { createRegistry } from '../src/core/registry.js';
import { createStore } from '../src/store/index.js';

const SETS = JSON.parse(readFileSync(new URL('fixtures/plain-words.json', import.meta.url), 'utf8'));

// The recorded answers leave out the fields without a value.
const CHANGE = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] };
const SLOT = { date: null, date_to: null, week_from: null, week_to: null, weekday: null, start: null, end: null, groups: [] };
const whole = ({ changes = [], questions = [] }) => ({
  changes: changes.map((c) => ({ ...CHANGE, ...c, when: (c.when ?? []).map((s) => ({ ...SLOT, ...s })) })),
  questions,
});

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
      const asked = /I am not sure about this:\n((?:- .*\n?)+)/.exec(reply)?.[1].trim().split('\n').map((l) => l.slice(2)) ?? [];
      assert.deepEqual({ message, statements: reply.split('send them after jarvis save:\n')[1], asks: asked }, { message, statements, asks });
    }
  });

  test(`plain words: questions, set ${n + 1}`, async (t) => {
    const { kb, say } = await setup(t, set);
    const names = new Set(kb.heads().map((e) => toPlain(kb.node(e.key).label)));
    for (const { message, finds, unknown = false } of set.questions) {
      const lines = (await say(`jarvis ${message}`, 'guest')).split('\n');
      const found = lines.map((l) => l.replace(/ (- (ANULAT|CANCELLED)|\((a trecut|past)\))$/, '')).filter((l) => names.has(l));
      assert.deepEqual({ message, finds: found, unknown: /^(Nu am (?:nimic|niciun nume) salvat|Nothing is saved|Nu am găsit nimic|I found nothing)/.test(lines[0]) }, { message, finds, unknown });
    }
  });
}
