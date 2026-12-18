import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
import { toPlain } from '../src/core/format.js';
import reset from '../src/commands/reset.js';

const inGroup = (handle, text) => handle({ text, sender: 'boss', chatId: 'gA', level: 'group' }).then(toPlain);

test('reset cmd: without "all" it only says what it would delete', async () => {
  let wiped = 0;
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', lifecycle: { wipe: () => { wiped += 1; } } });
  assert.match(await inGroup(handle, 'jarvis reset'), /deletes every announcement and scheduled message, for good/);
  assert.equal(wiped, 0);
});

test('reset cmd: an admin who is not the owner cannot wipe anything', async () => {
  const store = createStore({ path: ':memory:' });
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lifecycle = { wipe: () => assert.fail('only the owner may reach the wipe') };
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store, lifecycle });
  for (const sender of ['ana', 'rando']) {
    assert.match(await handle({ text: 'jarvis reset all', sender, chatId: 'gA', level: 'group' }), /Not allowed: only the owner can do that/, sender);
  }
  store.close();
});

test('reset cmd: "reset all" wipes the whole store and restarts (keeping the login)', async () => {
  const store = createStore({ path: ':memory:' });
  const lifecycle = { wipe: () => store.clearAll() }; // the real wipe also restarts; here we just wipe
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store, lifecycle });
  store.scoped('any').set('k', 'data');
  assert.match(toPlain(await handle({ text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' })), /Wiping all data/i);
  assert.equal(store.scoped('any').get('k'), undefined); // the store is empty
});

test('reset cmd: "reset all" reports unavailable when no wipe lifecycle is wired', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store }); // no lifecycle
  assert.match(await handle({ text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' }), /Not available here/i);
});
