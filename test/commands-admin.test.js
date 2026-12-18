import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import { toUserJid } from '../src/whatsapp/identity.js';
import admin from '../src/commands/admin.js';

const ping = { name: 'ping', summary: 'p', run: () => 'pong' };

function setup(opts = {}) {
  const store = createStore({ path: ':memory:' });
  const dispatch = createDispatcher(createRegistry([ping, admin]), { store, ...opts });
  const say = async (sender, text, over = {}) =>
    toPlain(await dispatch({ text, sender, level: 'private', chatId: sender, ...over }));
  return { store, say };
}

test('admin: the first person to claim in a private chat becomes the admin, and only the first', async () => {
  const { store, say } = setup();
  assert.match(await say('ana', 'jarvis admin claim', { level: 'group', chatId: 'g@g.us' }), /private chat/);
  assert.match(await say('ana', 'jarvis admin claim'), /You are now an admin/);
  assert.match(await say('ana', 'jarvis admin claim'), /You are already an admin/);
  assert.match(await say('mallory', 'jarvis admin claim'), /Not allowed: admins only/);
  assert.match(await say('mallory', 'jarvis admin list'), /Not allowed: admins only/);
  store.close();
});

test('admin: only the claim is open while there is no admin', async () => {
  const { store, say } = setup();
  assert.match(await say('mallory', 'jarvis admin add mallory'), /Not allowed: admins only/);
  assert.match(await say('mallory', 'jarvis admin'), /Not allowed: admins only/);
  store.close();
});

test('admin: add, list and remove', async () => {
  const { store, say } = setup({ admins: ['boss'] });
  assert.match(await say('boss', 'jarvis admin add ana'), /ana is now an admin/);
  assert.match(await say('boss', 'jarvis admin add ana'), /already an admin/);
  assert.match(await say('ana', 'jarvis admin'), /Admins \(2\)/); // an added admin has the same rights
  assert.match(await say('ana', 'jarvis admin list'), /boss boss \(fixed\)/);
  assert.match(await say('ana', 'jarvis admin remove boss'), /fixed admin/);
  assert.match(await say('boss', 'jarvis admin remove ana'), /no longer an admin/);
  assert.match(await say('boss', 'jarvis admin remove ana'), /is not an admin/);
  assert.match(await say('ana', 'jarvis admin'), /Not allowed/); // and loses them at once
  store.close();
});

test('admin: the last admin cannot be removed', async () => {
  const { store, say } = setup();
  await say('ana', 'jarvis admin claim');
  assert.match(await say('ana', 'jarvis admin remove ana'), /last admin/);
  store.close();
});

test('admin: a mention names the person, never the bot it addresses', async () => {
  const { store, say } = setup({ admins: ['boss'] });
  const over = { level: 'group', chatId: 'g@g.us', addressed: true, self: ['bot@lid'], mentionedJid: ['bot@lid', '7@lid'] };
  assert.match(await say('boss', 'admin add @7', over), /7 is now an admin/);
  assert.match(await say('boss', 'jarvis admin add jarvis'), /cannot be its own admin/);
  store.close();
});

test('admin: a person who cannot be resolved is refused, not stored', async () => {
  const { store, say } = setup({ admins: ['boss'], resolveUser: toUserJid });
  for (const junk of ['@Ana', 'Ana', '+40', '0712345678', '']) {
    assert.match(await say('boss', `jarvis admin add ${junk}`), /Usage: jarvis admin add/, junk);
  }
  assert.match(await say('boss', 'jarvis admin add +40 712 345 678'), /\+40712345678 is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['40712345678@s.whatsapp.net']);
  store.close();
});

test('admin: an unknown action shows the usage', async () => {
  const { store, say } = setup({ admins: ['boss'] });
  assert.match(await say('boss', 'jarvis admin promote ana'), /Usage: jarvis admin/);
  store.close();
});

test("admin: WhatsApp's own group-admin flag grants nothing", async () => {
  const { store, say } = setup({ admins: ['boss'] });
  const out = await say('u', 'jarvis admin list', { level: 'group', chatId: 'g@g.us', isAdmin: true });
  assert.match(out, /Not allowed: admins only/);
  store.close();
});
