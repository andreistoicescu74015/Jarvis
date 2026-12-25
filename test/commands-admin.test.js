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
  assert.match(await say('ana', 'jarvis admin claim'), /^You are the owner already\.$/);
  assert.match(await say('mallory', 'jarvis admin claim'), /^Only my admins can change what I know/m);
  await say('ana', 'jarvis admin add dan');
  assert.match(await say('dan', 'jarvis admin claim'), /^I have an owner already\.$/);
  store.close();
});

test('admin: only the claim is open while there is no owner', async () => {
  const { store, say } = setup();
  assert.match(await say('mallory', 'jarvis admin add mallory'), /^Only my admins can change what I know/m);
  assert.match(await say('mallory', 'jarvis admin'), /^Only my admins can change what I know/m);
  store.close();
});

test('admin: the owner adds and removes admins, an admin only sees them', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin add ana'), /ana is now an admin/);
  assert.match(await say('boss', 'jarvis admin add ana'), /is an admin already/);
  assert.match(await say('ana', 'jarvis admin'), /^Owner and admins \(2\)\n- boss boss \(owner\)\n- ana ana$/);
  for (const text of ['jarvis admin add dan', 'jarvis admin remove ana', 'jarvis admin remove boss']) {
    assert.match(await say('ana', text), /^Only the owner can add or remove admins/, text);
  }
  assert.match(await say('boss', 'jarvis admin remove ana'), /no longer an admin/);
  assert.match(await say('boss', 'jarvis admin remove ana'), /is not an admin/);
  assert.match(await say('ana', 'jarvis admin'), /^Only my admins/m); // the role is gone at once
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
    'Owner and admins (4)',
    '- boss boss (owner)',
    '- ana ana, admin since 3 December, last saved on 21 December',
    '- dan dan, admin since 3 December, has saved nothing yet',
    '- eva eva, admin since 3 December, has not written to me since',
    'jarvis admin add +40 712 345 678 makes somebody an admin, and jarvis admin remove with the number takes the role away.',
  ].join('\n'));
  assert.equal(await say('ana@lid', 'jarvis admin'), 'Owner and admins (4)\n- boss boss (owner)\n- ana ana\n- dan dan\n- eva eva');
  for (const sender of ['boss', 'dan']) assert.equal(await say(sender, 'jarvis admin', { level: 'group', chatId: 'g@g.us' }), 'Owner and admins (4)\nI show who they are only in a private chat.');
  store.close();
});

test('admin: the owner can be neither added nor removed', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin remove boss'), /boss is the owner/);
  assert.match(await say('boss', 'jarvis admin add boss'), /boss is the owner/);
  assert.match(await say('boss', 'jarvis admin'), /^Owner and admins \(1\)/);
  store.close();
});

test('admin: a mention names the person, never the bot it addresses', async () => {
  const { store, say } = setup({ owner: 'boss' });
  const over = { level: 'group', chatId: 'g@g.us', self: ['bot@lid'], mentionedJid: ['bot@lid', '7@lid'] };
  assert.match(await say('boss', 'jarvis admin add @7', over), /is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['7@lid']);
  assert.match(await say('boss', 'jarvis admin add jarvis'), /^I cannot be my own admin\.$/);
  store.close();
});

test('admin: a group does not see the phone number of the person, whichever id the mention has', async () => {
  const PN = '40733333333@s.whatsapp.net';
  const { store, say } = setup({ owner: 'boss', resolveUser: (id) => (id === '7@lid' ? PN : id) });
  for (const id of ['7@lid', PN]) {
    const inGroup = (sub, mentioned = id) => say('boss', `jarvis admin ${sub} @7`, { level: 'group', chatId: 'g@g.us', mentionedJid: [mentioned] });
    assert.match(await inGroup('add'), /^This person is now an admin\. I never write first, so ask them to send me jarvis help in a private chat: /);
    assert.equal(await inGroup('add'), 'This person is an admin already.');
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
    assert.match(await say('boss', `jarvis admin ${sub} ${who}`, how), /^Name one person: a mention or a phone number with its country code/, `${sub} ${who}`);
  }
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['7@lid']);
  store.close();
});

test('admin: a person who cannot be resolved is refused, not stored', async () => {
  const { store, say } = setup({ owner: 'boss', resolveUser: toUserJid });
  for (const junk of ['@Ana', 'Ana', '+40', '0712345678', '']) {
    assert.match(await say('boss', `jarvis admin add ${junk}`), /^Name one person: a mention or a phone number with its country code/, junk);
  }
  assert.match(await say('boss', 'jarvis admin add +40 712 345 678'), /\+40712345678 is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map((e) => e.key), ['40712345678@s.whatsapp.net']);
  store.close();
});

test('admin: the reply says what to do when WhatsApp hides the number, only after a number was typed', async () => {
  const { store, say } = setup({ owner: 'boss', resolveUser: toUserJid });
  const inGroup = (mentioned) => ({ level: 'group', chatId: 'g@g.us', mentionedJid: [mentioned] });
  assert.match(await say('boss', 'jarvis admin add +40 712 345 678'), /can do\. If it does not although the number is right, WhatsApp hides the number from me: remove the number with jarvis admin remove, then add them with a mention, in a group\.$/);
  for (const [who, over] of [['5678@lid'], ['@77', inGroup('77@lid')], ['@40733333333', inGroup('40733333333@s.whatsapp.net')]]) assert.match(await say('boss', `jarvis admin add ${who}`, over), /what an admin can do\.$/, who);
  await say('boss', 'jarvis ajutor');
  assert.match(await say('boss', 'jarvis admin add +40 722 222 222'), /un admin\. Dacă nu vede, deși numărul e bun, WhatsApp îmi ascunde numărul: scoate numărul cu jarvis admin remove, apoi adaugă persoana cu o mențiune, într-un grup\.$/);
  assert.match(await say('boss', 'jarvis admin add 6789@lid'), /ce poate face un admin\.$/);
  store.close();
});

test('admin: a sentence that starts with the word is not the command', async () => {
  const { store, say } = setup({ owner: 'boss' });
  assert.match(await say('boss', 'jarvis admin promote ana'), /cuvintele de după jarvis admin\. jarvis ajutor admin arată cum se folosește/);
  assert.equal(await say('boss', 'jarvis who are the admins?'), 'jarvis admin in a private chat shows who the admins are, and jarvis help admin how the owner chooses them.');
  const HOW = /^To make somebody an admin, send jarvis admin add and their phone number, such as jarvis admin add \+40 712 345 678\. jarvis admin remove with the same number takes the role away\.$/;
  for (const text of ['make Ana an admin', 'how do I add an admin?']) assert.match(await say('boss', `jarvis ${text}`), HOW, text);
  assert.match(await say('boss', 'jarvis cum o fac pe Ana admin?'), /^Ca să faci pe cineva admin, trimite jarvis admin add și numărul de telefon al persoanei, /);
  assert.match(await say('guest', 'jarvis admin cine e?'), /^Doar adminii mei pot schimba ce știu, /);
  store.close();
});

test("admin: WhatsApp's own group-admin flag grants nothing", async () => {
  const { store, say } = setup({ owner: 'boss' });
  const out = await say('u', 'jarvis admin list', { level: 'group', chatId: 'g@g.us', isAdmin: true });
  assert.match(out, /^Only my admins can change what I know/m);
  store.close();
});
