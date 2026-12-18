import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';
import ping from '../src/commands/ping.js';
import help from '../src/commands/help.js';
import shutdown from '../src/commands/shutdown.js';
import schedule from '../src/commands/schedule.js';
import admin from '../src/commands/admin.js';

const dispatch = createDispatcher(createRegistry([ping, help, shutdown, schedule]), { owner: 'boss' });
const handle = async (msg) => toPlain(await dispatch(msg));

test('help: greets and explains how to address the bot', async () => {
  const out = await handle({ text: 'jarvis help', sender: 'rando', level: 'group' });
  assert.match(out, /In a group, start with jarvis or @mention me; in a private chat, just write/);
  assert.match(out, /ping: /); // a public command is listed
});

test('help: hides commands the caller cannot run', async () => {
  const asUser = await handle({ text: 'jarvis help', sender: 'rando', level: 'group' });
  assert.doesNotMatch(asUser, /shutdown: |schedule: |For admins/);
  const asAdmin = await handle({ text: 'jarvis help', sender: 'boss', level: 'group' });
  assert.match(asAdmin, /shutdown: /);
  assert.match(asAdmin, /schedule: /);
});

test('help admin: lists only the admin commands, and only for an admin', async () => {
  const out = await handle({ text: 'jarvis help admin', sender: 'boss', level: 'group' });
  assert.match(out, /Admin commands/);
  assert.match(out, /schedule: /);
  assert.doesNotMatch(out, /ping: |shutdown: /);
  const refused = await handle({ text: 'jarvis help admin', sender: 'rando', level: 'group' });
  assert.match(refused, /No admin commands available to you/);
});

test('help: says how the owner is made, only while there is none', async () => {
  const fresh = createDispatcher(createRegistry([ping, help, admin]), {});
  const ask = { text: 'jarvis help', sender: 'rando', level: 'private', chatId: 'dm' };
  assert.match(toPlain(await fresh(ask)), /no owner yet: send jarvis admin claim/);
  const settled = createDispatcher(createRegistry([ping, help, admin]), { owner: 'boss' });
  assert.doesNotMatch(toPlain(await settled(ask)), /admin claim/);
});

test('help: the full list goes from what anyone can use to what only the owner can', async () => {
  const store = createStore({ path: ':memory:' });
  const full = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const out = toPlain(await full({ text: 'jarvis help', sender: 'boss', chatId: 'g@g.us', level: 'group' }));
  const lines = out.split('\n');
  const at = (needle) => lines.findIndex((l) => l.includes(needle));
  assert.ok(at('- whoami:') >= 0 && at('- whoami:') < at('For admins'));
  assert.ok(at('- schedule:') > at('For admins') && at('- schedule:') < at('For the owner'));
  assert.ok(at('- shutdown:') > at('For the owner'));
  store.close();
});
