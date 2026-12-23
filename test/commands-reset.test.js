import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
import { toPlain } from '../src/core/format.js';
import reset from '../src/commands/reset.js';

const inGroup = (handle, text) => handle({ text, sender: 'boss', chatId: 'gA', level: 'group' }).then(toPlain);

test('reset cmd: without "all" it only says what it would delete, and how it can be brought back', async () => {
  let wiped = 0;
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', lifecycle: { wipe: () => { wiped += 1; } } });
  assert.match(await inGroup(handle, 'jarvis reset'), /^This deletes everything that is saved, and jarvis undo cannot take it back\. Send jarvis reset all if you mean it\. After that, only somebody with access to the server can bring back what the last daily copy has: https:/);
  assert.equal(wiped, 0);
});

test('reset cmd: an admin who is not the owner cannot wipe anything', async () => {
  const store = createStore({ path: ':memory:' });
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lifecycle = { wipe: () => assert.fail('only the owner may reach the wipe') };
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store, lifecycle });
  for (const sender of ['ana', 'rando']) {
    assert.match(await handle({ text: 'jarvis reset all', sender, chatId: 'gA', level: 'group' }), /^Only my owner can do that\.$/m, sender);
  }
  store.close();
});

test('reset cmd: "reset all" answers first, and wipes the whole store after that', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store, lifecycle: { wipe: () => store.clearAll() } });
  store.scoped('any').set('k', 'data');
  const msg = { text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' };
  assert.match(toPlain(await handle(msg)), /^Deleting everything that is saved, and restarting\..* and the daily copies of the last 14 days stay\. How to go back to one: https:\S+$/);
  assert.equal(store.scoped('any').get('k'), 'data');
  await msg.after();
  assert.equal(store.scoped('any').get('k'), undefined);
});

test('reset cmd: "reset all" reports unavailable when no wipe lifecycle is wired', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([reset]), { owner: 'boss', store }); // no lifecycle
  assert.match(await handle({ text: 'jarvis reset all', sender: 'boss', chatId: 'gA', level: 'group' }), /can't do that here/);
});
