import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createAdmins } from '../src/core/admins.js';
import { createScheduler } from '../src/core/scheduler.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import status from '../src/commands/status.js';

test('status: counts what Jarvis holds, the same from every chat', async () => {
  const store = createStore();
  const scheduler = createScheduler(store);
  const handle = createDispatcher(createRegistry([status]), { owner: 'boss', store, scheduler });
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  for (const chatId of ['g@g.us', 'boss']) scheduler.add({ chatId, createdBy: 'boss', when: 'in 2h', text: 'x' });
  scheduler.setEnabled('s1', false);
  store.kb.batch({ by: 'boss', chatId: 'boss', source: '' }, (tx) => {
    tx.ensureNode({ key: 'atlas', kind: 'subject', label: 'Atlas' });
    tx.add('atlas', { text: 'x' });
  });
  const ask = async (sender, over) => toPlain(await handle({ text: 'jarvis status', sender, ...over }));
  const expected = 'Status\n- Announcements: 1\n- Scheduled: 2 (1 paused)\n- Admins: 2';
  assert.equal(await ask('boss', { chatId: 'g@g.us', level: 'group' }), expected);
  assert.equal(await ask('ana', { chatId: 'ana', level: 'private' }), expected);
  assert.match(await ask('member', { chatId: 'g@g.us', level: 'group' }), /Not allowed: admins only/);
  store.close();
});

test('status: without a store or a scheduler it reports only what it knows', async () => {
  const handle = createDispatcher(createRegistry([status]), { owner: 'boss' });
  assert.equal(toPlain(await handle({ text: 'jarvis status', sender: 'boss' })), 'Status\n- Admins: 1');
});
