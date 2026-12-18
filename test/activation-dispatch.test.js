import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { createActivation } from '../src/core/activation.js';
import { createScheduler } from '../src/core/scheduler.js';
import { toPlain } from '../src/core/format.js';
import groups from '../src/commands/groups.js';

const ping = { name: 'ping', summary: 'p', run: () => 'pong' };
const inGroup = (sender, text, over = {}) => ({ text, sender, level: 'group', chatId: 'g@g.us', ...over });

function setup(opts = {}) {
  const store = createStore({ path: ':memory:' });
  const activation = createActivation(store);
  const handle = createDispatcher(createRegistry([ping, groups]), {
    admins: ['boss'],
    store,
    requireActivation: true,
    listGroups: async () => [{ id: 'g@g.us', name: 'G' }],
    ...opts,
  });
  return { store, activation, handle };
}

test('activation gate: an inactive group is silent for everyone, and an admin only opens it with `groups`', async () => {
  const { store, activation, handle } = setup();
  assert.equal(await handle(inGroup('u', 'jarvis ping')), undefined);
  assert.equal(await handle(inGroup('boss', 'jarvis ping')), undefined); // talking there does not activate it
  assert.equal(await handle(inGroup('u', 'jarvis groups activate')), undefined); // no refusal either: pure silence
  assert.equal(activation.isActive('g@g.us'), false);
  assert.match(toPlain(await handle(inGroup('boss', 'jarvis groups activate'))), /Activated Jarvis in G/);
  assert.equal(activation.isActive('g@g.us'), true);
  store.close();
});

test('activation gate: once activated, commands work for everyone in the group', async () => {
  const { store, activation, handle } = setup();
  activation.activate('g@g.us', 'boss');
  assert.equal(await handle(inGroup('u', 'jarvis ping')), 'pong');
  store.close();
});

test('activation gate: every group of a community is activated on its own', async () => {
  const { store, activation, handle } = setup();
  activation.activate('c@g.us', 'boss');
  assert.equal(await handle(inGroup('u', 'jarvis ping', { level: 'community', chatId: 'c@g.us' })), 'pong');
  assert.equal(await handle(inGroup('u', 'jarvis ping', { level: 'community', chatId: 's@g.us' })), undefined);
  store.close();
});

test('activation gate: private chats are never gated - anyone may talk to Jarvis there', async () => {
  const { store, handle } = setup();
  assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'private', chatId: 'dm' }), 'pong');
  store.close();
});

test('activation gate: off by default (requireActivation unset) - groups respond', async () => {
  const { store, handle } = setup({ requireActivation: undefined });
  assert.equal(await handle(inGroup('u', 'jarvis ping')), 'pong');
  store.close();
});

test('activation: a fresh activation announces in the group, a repeated one does not', async () => {
  const sent = [];
  const { store, handle } = setup({ send: (target, text) => sent.push({ target, text }) });
  await handle(inGroup('boss', 'jarvis groups activate'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].target, 'g@g.us');
  assert.match(toPlain(sent[0].text), /Jarvis is active here/);
  await handle(inGroup('boss', 'jarvis groups activate'));
  assert.equal(sent.length, 1);
  store.close();
});

test('activation: deactivating a group clears its schedules and its own data, and no other chat', async () => {
  const store = createStore({ path: ':memory:' });
  const activation = createActivation(store);
  const scheduler = createScheduler(store);
  const handle = createDispatcher(createRegistry([groups]), {
    admins: ['boss'],
    store,
    scheduler,
    requireActivation: true,
    listGroups: async () => [{ id: 'gA@g.us', name: 'A' }, { id: 'gB@g.us', name: 'B' }],
  });
  for (const id of ['gA@g.us', 'gB@g.us']) {
    activation.activate(id, 'boss');
    scheduler.add({ chatId: id, createdBy: 'boss', when: 'in 1h', text: 'reminder' });
    store.scoped(`group:${id}`).set('k', 'data');
  }
  await handle({ text: 'jarvis groups deactivate gA@g.us', sender: 'boss', level: 'private', chatId: 'dm' });
  assert.equal(activation.isActive('gA@g.us'), false);
  assert.equal(scheduler.list('gA@g.us').length, 0);
  assert.equal(store.scoped('group:gA@g.us').get('k'), undefined);
  assert.equal(activation.isActive('gB@g.us'), true);
  assert.equal(scheduler.list('gB@g.us').length, 1);
  assert.equal(store.scoped('group:gB@g.us').get('k'), 'data');
  store.close();
});

test('activation: chatRemoved (the platform removal hook) runs the same teardown, activated or not', async () => {
  const store = createStore({ path: ':memory:' });
  const activation = createActivation(store);
  const scheduler = createScheduler(store);
  activation.activate('gA@g.us', 'boss'); // gB has no activation entry of its own
  for (const id of ['gA@g.us', 'gB@g.us']) scheduler.add({ chatId: id, createdBy: 'boss', when: 'in 1h', text: 'reminder' });
  store.scoped('community:gA@g.us').set('k', 'data');
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, requireActivation: true, scheduler });
  handle.chatRemoved('gA@g.us');
  handle.chatRemoved('gB@g.us');
  assert.equal(activation.isActive('gA@g.us'), false);
  assert.equal(store.scoped('community:gA@g.us').get('k'), undefined);
  assert.equal(scheduler.listAll().length, 0);
  store.close();
});
