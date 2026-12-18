import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createScheduler } from '../src/core/scheduler.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createActivation } from '../src/core/activation.js';
import { toPlain } from '../src/core/format.js';
import status from '../src/commands/status.js';

const GROUP = 'g@g.us';
function setup() {
  const store = createStore({ path: ':memory:' });
  const scheduler = createScheduler(store);
  const handle = createDispatcher(createRegistry([status]), { admins: ['boss', 'ana'], store, scheduler });
  const ask = (sender, over = {}) =>
    handle({ text: 'jarvis status', sender, chatId: GROUP, level: 'group', ...over }).then(toPlain);
  return { store, scheduler, ask };
}

test('status: one answer to how the chat is set up', async () => {
  const { store, scheduler, ask } = setup();
  assert.match(await ask('boss'), /Jarvis is off here/);
  createActivation(store).activate(GROUP, 'boss');
  for (const text of ['unu', 'doi']) scheduler.add({ chatId: GROUP, createdBy: 'boss', when: 'in 2h', text });
  scheduler.setEnabled('s1', GROUP, false);
  const out = await ask('boss');
  assert.match(out, /Jarvis is on here/);
  assert.match(out, /Admins: 2/);
  assert.match(out, /Scheduled here: 2 \(1 paused\)/);
  store.close();
});

test('status: a private chat is never gated, so there is no on or off to report', async () => {
  const { store, ask } = setup();
  const out = await ask('boss', { chatId: 'boss', level: 'private' });
  assert.doesNotMatch(out, /Jarvis is/);
  assert.match(out, /Scheduled here: 0/);
  store.close();
});

test('status: is admin-only', async () => {
  const { store, ask } = setup();
  assert.match(await ask('member'), /Not allowed: admins only/);
  store.close();
});

test('status: without a store or a scheduler it reports only what it knows', async () => {
  const handle = createDispatcher(createRegistry([status]), { admins: ['boss'] });
  const out = toPlain(await handle({ text: 'jarvis status', sender: 'boss', chatId: GROUP, level: 'group' }));
  assert.match(out, /Admins: 1/);
  assert.doesNotMatch(out, /Scheduled|Jarvis is/);
});
