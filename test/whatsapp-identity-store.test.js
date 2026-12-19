import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createIdentityStore } from '../src/whatsapp/identity-store.js';
import { toUserJid } from '../src/whatsapp/identity.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { commands } from '../src/commands/index.js';

const LID = '1001@lid';
const PN = '40700000001@s.whatsapp.net';
const inGroup = (lid, pn) => ({ remoteJid: 'g@g.us', participant: lid, participantAlt: pn });

test('identity: one person by either id, learned from a group or a private chat, and kept', () => {
  const store = createStore();
  const id = createIdentityStore(store);
  assert.equal(id.same(LID, PN), false);
  id.learn(inGroup(LID, PN));
  for (const known of [id, createIdentityStore(store)]) {
    assert.equal(known.same(LID, PN), true);
    assert.equal(known.same(PN, '1001:7@lid'), true); // a device of the same account
    assert.equal(known.resolve(LID), PN);
    assert.equal(known.accountOf(PN), LID);
  }
  id.learn({ remoteJid: '2002@lid', remoteJidAlt: '40700000002@s.whatsapp.net' });
  assert.equal(id.same('2002@lid', '40700000002@s.whatsapp.net'), true);
  assert.equal(id.same(LID, '2002@lid'), false);
  store.close();
});

test('identity: a key with one id, or of a group alone, teaches nothing', () => {
  const store = createStore();
  const id = createIdentityStore(store);
  for (const key of [null, undefined, {}, { remoteJid: 'g@g.us', participant: LID }, { remoteJid: PN }, { remoteJid: 'g@g.us', remoteJidAlt: LID }]) id.learn(key);
  assert.deepEqual(store.scoped('wa-identity').list(), []);
  assert.deepEqual([id.accountOf(PN), id.accountOf(LID), id.resolve(LID), id.same('', '')], ['', LID, LID, false]);
  store.close();
});

test('identity: the newest pair wins, and nothing is left of the old one', () => {
  const store = createStore();
  const id = createIdentityStore(store);
  id.learn(inGroup(LID, PN));
  id.learn(inGroup('7777@lid', PN)); // the number has a new owner
  assert.equal(id.accountOf(PN), '7777@lid');
  assert.equal(id.same(LID, PN), false);
  id.learn(inGroup('7777@lid', '40700000009@s.whatsapp.net')); // who then changes to another number
  assert.equal(id.accountOf(PN), '');
  assert.equal(store.scoped('wa-identity').list().length, 2);
  store.close();
});

test('roles: an admin keeps the role with a new number, and a number does not bring it to its next owner', async () => {
  const store = createStore();
  const id = createIdentityStore(store);
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss@s.whatsapp.net', store, match: id.same, accountOf: id.accountOf, resolveUser: (typed) => id.resolve(toUserJid(typed)) });
  const say = async (sender, key, text) => {
    id.learn(key);
    return toPlain(await handle({ text, sender, level: 'group', chatId: 'g@g.us' }));
  };
  await say('boss@s.whatsapp.net', {}, `jarvis admin add ${PN}`);
  assert.match(await say(LID, inGroup(LID, PN), 'jarvis whoami'), /\(admin\)/);
  // The number goes to somebody else, who writes from a group or in private.
  assert.doesNotMatch(await say('7777@lid', inGroup('7777@lid', PN), 'jarvis whoami'), /admin/);
  assert.doesNotMatch(await say(PN, { remoteJid: PN, remoteJidAlt: '7777@lid' }, 'jarvis whoami'), /admin/);
  // The admin goes on with the same account and another number.
  assert.match(await say(LID, inGroup(LID, '40700000005@s.whatsapp.net'), 'jarvis whoami'), /\(admin\)/);
  // The owner can give the role to the new person on the old number, and take it from either.
  assert.match(await say('boss@s.whatsapp.net', {}, 'jarvis admin remove +40700000005'), /no longer an admin/);
  assert.doesNotMatch(await say(LID, inGroup(LID, '40700000005@s.whatsapp.net'), 'jarvis whoami'), /admin/);
  store.close();
});
