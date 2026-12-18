import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import reset from '../src/commands/reset.js';
import { createScheduler } from '../src/core/scheduler.js';

const inGroup = (handle, text) => handle({ text, sender: 'boss', chatId: 'gA', level: 'group' }).then(toPlain);

test("reset cmd: an admin clears this chat's data, and no other chat's", async () => {
  const store = createStore({ path: ':memory:' });
  const scheduler = createScheduler(store);
  const handle = createDispatcher(createRegistry([reset]), { admins: ['boss'], store, scheduler });
  for (const chatId of ['gA', 'gB']) scheduler.add({ chatId, createdBy: 'boss', when: 'in 1h', text: 'x' });
  assert.match(await inGroup(handle, 'jarvis reset'), /Cleared this chat's scheduled messages/);
  assert.equal(scheduler.list('gA').length, 0);
  assert.equal(scheduler.list('gB').length, 1);
});

test('reset cmd: reset is admin-only', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([reset]), { admins: ['boss'], store });
  assert.match(
    await handle({ text: 'jarvis reset', sender: 'rando', chatId: 'gA', level: 'group' }),
    /Not allowed: admins only/,
  );
});

test('reset cmd: "reset all" wipes the whole store and restarts (keeping the login)', async () => {
  const store = createStore({ path: ':memory:' });
  const lifecycle = { wipe: () => store.clearAll() }; // the real wipe also restarts; here we just wipe
  const handle = createDispatcher(createRegistry([reset]), { admins: ['boss'], store, lifecycle });
  store.scoped('group:gA').set('k', 'data');
  assert.match(toPlain(await handle({ text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' })), /Wiping all data/i);
  assert.equal(store.scoped('group:gA').get('k'), undefined); // the store is empty
});

test('reset cmd: "reset all" reports unavailable when no wipe lifecycle is wired', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([reset]), { admins: ['boss'], store }); // no lifecycle
  assert.match(await handle({ text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' }), /Not available here/i);
});
