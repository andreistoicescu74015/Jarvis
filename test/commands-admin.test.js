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

test('admin: the first person to claim in a private chat becomes the owner, and only the first', async () => {
  const { store, say } = setup();
  assert.match(await say('ana', 'jarvis admin claim', { level: 'group', chatId: 'g@g.us' }), /private chat/);
  assert.match(await say('ana', 'jarvis admin claim'), /You are now the owner/);
  assert.match(await say('ana', 'jarvis admin claim'), /already the owner/);
  assert.match(await say('mallory', 'jarvis admin claim'), /Not allowed: admins only/);
  await say('ana', 'jarvis admin add dan');
  assert.match(await say('dan', 'jarvis admin claim'), /already has an owner/);
  store.close();
});

test('admin: only the claim is open while there is no owner', async () => {
  const { store, say } = setup();
  assert.match(await say('mallory', 'jarvis admin add mallory'), /Not allowed: admins only/);
  assert.match(await say('mallory', 'jarvis admin'), /Not allowed: admins only/);
  store.close();
});

test('admin: the owner adds and removes admins, an admin only sees them', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin add ana'), /ana is now an admin/);
  assert.match(await say('boss', 'jarvis admin add ana'), /already an admin/);
  assert.match(await say('ana', 'jarvis admin'), /Admins \(2\)\n- boss boss \(owner\)\n- ana ana$/);
  for (const text of ['jarvis admin add dan', 'jarvis admin remove ana', 'jarvis admin remove boss']) {
    assert.match(await say('ana', text), /only the owner can add or remove admins/, text);
  }
  assert.match(await say('boss', 'jarvis admin remove ana'), /no longer an admin/);
  assert.match(await say('boss', 'jarvis admin remove ana'), /is not an admin/);
  assert.match(await say('ana', 'jarvis admin'), /Not allowed/); // the role is gone at once
  store.close();
});

test('admin: the owner sees since when each one is an admin and the last save, and a group sees only how many there are', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 3, 9) });
  const resolveUser = (id) => ({ 'ana@lid': 'ana' })[id] ?? id; // writes with another id than the one that was added
  const match = (a, b) => resolveUser(a) === resolveUser(b);
  const { store, say } = setup({ owner: 'boss', resolveUser, match });
  for (const id of ['ana', 'dan', 'eva']) await say('boss', `jarvis admin add ${id}`);
  store.kb.batch({ by: 'ana@lid', chatId: 'x', source: '' }, () => {});
  t.mock.timers.setTime(new Date(2026, 11, 21, 9).getTime());
  store.kb.batch({ by: 'ana@lid', chatId: 'x', source: '' }, () => {});
  await say('dan', 'jarvis ping');
  assert.equal(await say('boss', 'jarvis admin'), [
    'Admins (4)',
    '- boss boss (owner)',
    '- ana ana, since 3 December, last save 21 December',
    '- dan dan, since 3 December, no save',
    '- eva eva, since 3 December, has not written since',
  ].join('\n'));
  assert.equal(await say('ana@lid', 'jarvis admin'), 'Admins (4)\n- boss boss (owner)\n- ana ana\n- dan dan\n- eva eva');
  for (const sender of ['boss', 'dan']) assert.equal(await say(sender, 'jarvis admin', { level: 'group', chatId: 'g@g.us' }), 'Admins (4)\nI show who they are only in a private chat.');
  store.close();
});

test('admin: the owner can be neither added nor removed', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin remove boss'), /boss is the owner/);
  assert.match(await say('boss', 'jarvis admin add boss'), /boss is the owner/);
  assert.match(await say('boss', 'jarvis admin'), /Admins \(1\)/);
  store.close();
});

test('admin: a mention names the person, never the bot it addresses', async () => {
  const { store, say } = setup({ owner: 'boss' });
  const over = { level: 'group', chatId: 'g@g.us', self: ['bot@lid'], mentionedJid: ['bot@lid', '7@lid'] };
  assert.match(await say('boss', 'jarvis admin add @7', over), /is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['7@lid']);
  assert.match(await say('boss', 'jarvis admin add jarvis'), /cannot be its own admin/);
  store.close();
});

test('admin: a group does not see the phone number of the person, whichever id the mention has', async () => {
  const PN = '40733333333@s.whatsapp.net';
  const { store, say } = setup({ owner: 'boss', resolveUser: (id) => (id === '7@lid' ? PN : id) });
  for (const id of ['7@lid', PN]) {
    const inGroup = (sub, mentioned = id) => say('boss', `jarvis admin ${sub} @7`, { level: 'group', chatId: 'g@g.us', mentionedJid: [mentioned] });
    assert.deepEqual([await inGroup('add'), await inGroup('add')], ['This person is now an admin.', 'This person is already an admin.']);
    assert.deepEqual([await inGroup('remove'), await inGroup('remove')], ['This person is no longer an admin.', 'This person is not an admin.']);
    assert.match(await inGroup('add', 'boss'), /^This person is the owner/);
    assert.equal(await say('boss', `jarvis admin remove ${id}`), '+40733333333 is not an admin.');
  }
  store.close();
});

test('admin: two people in one message are refused, or the second one would be left out', async () => {
  const { store, say } = setup({ owner: 'boss' });
  await say('boss', 'jarvis admin add 7@lid');
  const over = { level: 'group', chatId: 'g@g.us', self: ['bot@lid'], mentionedJid: ['bot@lid', '7@lid', '8@lid'] };
  const withNumber = { ...over, mentionedJid: ['bot@lid', '7@lid'] };
  for (const sub of ['add', 'remove']) for (const [who, how] of [['@7 @8', over], ['@7 +40733333333', withNumber], ['40733333333 @7', withNumber]]) {
    assert.match(await say('boss', `jarvis admin ${sub} ${who}`, how), /^I need one mention or one phone number with its country code/, `${sub} ${who}`);
  }
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['7@lid']);
  store.close();
});

test('admin: a person who cannot be resolved is refused, not stored', async () => {
  const { store, say } = setup({ owner: 'boss', resolveUser: toUserJid });
  for (const junk of ['@Ana', 'Ana', '+40', '0712345678', '']) {
    assert.match(await say('boss', `jarvis admin add ${junk}`), /I need one mention or one phone number with its country code/, junk);
  }
  assert.match(await say('boss', 'jarvis admin add +40 712 345 678'), /\+40712345678 is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['40712345678@s.whatsapp.net']);
  store.close();
});

test('admin: a sentence that starts with the word is not the command', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin promote ana'), /jarvis admin does not go with those words\. jarvis help admin explains it/);
  assert.equal(await say('guest', 'jarvis admin cine e?'), 'Încă nu am nimic salvat.');
  store.close();
});

test("admin: WhatsApp's own group-admin flag grants nothing", async () => {
  const { store, say } = setup({ owner: 'boss' });
  const out = await say('u', 'jarvis admin list', { level: 'group', chatId: 'g@g.us', isAdmin: true });
  assert.match(out, /Not allowed: admins only/);
  store.close();
});
