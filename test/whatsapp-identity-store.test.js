import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createIdentityStore } from '../src/whatsapp/identity-store.js';
import { toUserJid } from '../src/whatsapp/identity.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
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

/** A bot that knows people by both ids. `boss` is a message of the owner in a private chat, and `say` one of somebody else in a group. */
function bot() {
  const store = createStore();
  const id = createIdentityStore(store);
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss@s.whatsapp.net', store, match: id.same, accountOf: id.accountOf, resolveUser: (typed) => id.resolve(toUserJid(typed)) });
  const say = async (sender, key, text, over = {}) => {
    id.learn(key);
    return toPlain(await handle({ text, sender, level: 'group', chatId: 'g@g.us', ...over }));
  };
  const boss = (text) => say('boss@s.whatsapp.net', {}, text, { level: 'private', chatId: 'boss@s.whatsapp.net' });
  const isAdmin = async (lid, pn) => /\(admin\)/.test(await say(lid, inGroup(lid, pn), 'jarvis whoami'));
  return { store, id, say, boss, isAdmin };
}

const NEW = '40700000005@s.whatsapp.net';
const PAIRS = [[LID, '7777@lid'], ['7777@lid', LID]]; // entries are read in order, and one account sorts before the numbers and one after them

test('roles: an admin keeps the role with a new number, and a number does not bring it to its next owner', async () => {
  const { store, say, boss } = bot();
  await say('boss@s.whatsapp.net', {}, `jarvis admin add ${PN}`);
  assert.match(await say(LID, inGroup(LID, PN), 'jarvis whoami'), /\(admin\)/);
  // The number goes to somebody else, who writes from a group or in private.
  assert.doesNotMatch(await say('7777@lid', inGroup('7777@lid', PN), 'jarvis whoami'), /admin/);
  assert.doesNotMatch(await say(PN, { remoteJid: PN, remoteJidAlt: '7777@lid' }, 'jarvis whoami'), /admin/);
  // The admin goes on with the same account and another number.
  assert.match(await say(LID, inGroup(LID, NEW), 'jarvis whoami'), /\(admin\)/);
  assert.match(await boss('jarvis admin'), /^Owner and admins \(2\)\n.+\n- \+40700000005, admin since .+, has saved nothing yet\n[^-]/); // and is shown with it
  // The owner can give the role to the new person on the old number, and take it from either.
  assert.match(await say('boss@s.whatsapp.net', {}, 'jarvis admin remove +40700000005'), /no longer an admin/);
  assert.doesNotMatch(await say(LID, inGroup(LID, NEW), 'jarvis whoami'), /admin/);
  store.close();
});

test('roles: an old number without an account next to it does not bring the role either', async () => {
  const { store, say, boss, isAdmin } = bot();
  await boss(`jarvis admin add ${PN}`);
  assert.deepEqual([await isAdmin(LID, PN), await isAdmin(LID, NEW)], [true, true]);
  assert.doesNotMatch(await say(PN, { remoteJid: PN }, 'jarvis whoami'), /admin/);
  store.close();
});

test('roles: the next holder of an old number can be an admin too, and each of the two loses only their own role', async () => {
  for (const [ana, dan] of PAIRS) for (const named of [PN, dan]) for (const hasWritten of [true, false]) {
    const { store, boss, isAdmin } = bot();
    const roles = async () => [await isAdmin(ana, NEW), await isAdmin(dan, PN)];
    await boss(`jarvis admin add ${PN}`);
    await isAdmin(ana, PN);
    await isAdmin(ana, NEW);
    if (hasWritten) await isAdmin(dan, PN);
    assert.match(await boss(`jarvis admin add ${named}`), /is now an admin/);
    assert.deepEqual(await roles(), [true, true]);
    assert.match(await boss(`jarvis admin remove ${PN}`), /is no longer an admin/);
    assert.deepEqual(await roles(), [true, false]);
    store.close();
  }
});

test('roles: an admin can be removed by the account, or by the number they were added with, also when somebody else has it now', async () => {
  for (const named of [LID, PN]) for (const hasWritten of [true, false]) {
    const { store, boss, isAdmin } = bot();
    await boss(`jarvis admin add ${PN}`);
    assert.deepEqual([await isAdmin(LID, PN), await isAdmin(LID, NEW)], [true, true]);
    if (hasWritten) await isAdmin('7777@lid', PN);
    assert.match(await boss(`jarvis admin remove ${named}`), /is no longer an admin/);
    assert.equal(await isAdmin(LID, NEW), false);
    store.close();
  }
});

test('roles: who is added by the account, with a mention or a typed id, gets the role, and not the next holder of their number', async () => {
  const inPrivate = { level: 'private', chatId: 'boss@s.whatsapp.net' };
  const mention = { mentionedJid: [LID] };
  for (const [who, how] of [['@1001', mention], [LID, inPrivate]]) for (const nextWritesFirst of [true, false]) {
    const { store, say, boss, isAdmin } = bot();
    assert.equal(await isAdmin(LID, PN), false); // from here on the pair is known
    assert.match(await say('boss@s.whatsapp.net', {}, `jarvis admin add ${who}`, how), /is now an admin/);
    // The number has gone to somebody else, before a message of the admin with the new one.
    if (nextWritesFirst) assert.equal(await isAdmin('7777@lid', PN), false);
    assert.equal(await isAdmin(LID, NEW), true);
    assert.equal(await isAdmin('7777@lid', PN), false);
    assert.match(await boss('jarvis admin'), /^Owner and admins \(2\)\n.+\n- \+40700000005, admin since .+, has saved nothing yet\n[^-]/);
    assert.match(await boss('jarvis admin remove +40700000005'), /is no longer an admin/);
    assert.equal(await isAdmin(LID, NEW), false);
    store.close();
  }
});

test('roles: who is added by a pasted id with a device has not written by that', async () => {
  const { store, boss, isAdmin } = bot();
  assert.match(await boss('jarvis admin add 1001:7@lid'), /is now an admin/);
  assert.deepEqual(store.scoped('admins').list().map(({ key, value }) => [key, value.account]), [[LID, undefined]]);
  assert.match(await boss('jarvis admin'), /\n- 1001 1001@lid, admin since .+, has not written to me since\n/);
  assert.equal(await isAdmin(LID, PN), true);
  assert.match(await boss('jarvis admin'), /\n- \+40700000001, admin since .+, has saved nothing yet\n/);
  store.close();
});

test('roles: an admin who was added by number and with a mention is listed once after the first message, as somebody who wrote', async () => {
  for (const [lid] of PAIRS) for (const ids of [[lid, PN], [PN, lid]]) {
    const { store, boss, isAdmin } = bot();
    for (const id of ids) assert.match(await boss(`jarvis admin add ${id}`), /is now an admin/);
    assert.equal(await isAdmin(lid, PN), true);
    assert.match(await boss('jarvis admin'), /^Owner and admins \(2\)\n.+\n- \+40700000001, admin since .+, has saved nothing yet\n[^-]/);
    assert.match(await boss(`jarvis admin remove ${ids[0]}`), /is no longer an admin/);
    assert.equal(await isAdmin(lid, PN), false);
    store.close();
  }
});

test('roles: who is known by both ids has written, also before they got the role, and of the others it is said since when they have not', async () => {
  const { store, boss, isAdmin } = bot();
  assert.equal(await isAdmin(LID, PN), false);
  await boss(`jarvis admin add ${PN}`);
  assert.match(await boss('jarvis admin'), /\n- \+40700000001, .+, has saved nothing yet\n/);
  await boss('jarvis admin add 7777@lid');
  assert.match(await boss('jarvis admin'), /\n- 7777 7777@lid, admin since .+, has not written to me since\n/);
  store.close();
});

test('roles: what an admin saved is theirs after the number changed, whichever id the message had', async () => {
  for (const [sender, key] of [[PN, { remoteJid: PN, remoteJidAlt: LID }], [LID, { remoteJid: LID, remoteJidAlt: PN }]]) {
    const { store, say, boss } = bot();
    await boss(`jarvis admin add ${PN}`);
    for (const text of ['jarvis save\nadd atlas\ntext: x', 'jarvis yes']) await say(sender, key, text, { level: 'private', chatId: sender });
    await say(LID, inGroup(LID, NEW), 'jarvis ping');
    assert.match(await boss('jarvis admin'), /\n- \+40700000005, admin since .+, last saved on .+\n/);
    assert.match(await boss('jarvis status'), /\n\+40700000005, 1 save\n/);
    store.close();
  }
});

test('roles: an admin who becomes the owner with a new number is listed once, and stays the owner', async () => {
  const { store, id, boss, isAdmin } = bot();
  await boss(`jarvis admin add ${PN}`);
  assert.deepEqual([await isAdmin(LID, PN), await isAdmin(LID, NEW)], [true, true]);
  for (const owner of [NEW, LID]) assert.deepEqual(createAdmins({ owner, store, match: id.same, accountOf: id.accountOf }).list(), [{ id: owner, owner: true }]);
  const admins = createAdmins({ owner: NEW, store, match: id.same, accountOf: id.accountOf });
  for (const any of [PN, NEW, LID]) admins.remove(any);
  assert.deepEqual([admins.isOwner(LID), admins.isOwner(NEW), admins.isOwner(PN)], [true, true, false]);
  store.close();
});

test('yes: it saves the newest change of its author, whichever of the two ids a message has', async () => {
  const { store, say, boss } = bot();
  await boss(`jarvis admin add ${PN}`);
  await boss('jarvis admin add 7777@lid');
  const inPrivate = (id, other) => (text) => say(id, { remoteJid: id, remoteJidAlt: other }, text, { level: 'private', chatId: id });
  const [byNumber, byAccount] = [inPrivate(PN, LID), inPrivate(LID, PN)];
  await byNumber('jarvis save\nadd atlas/old\ntext: x');
  await byAccount('jarvis save\nadd atlas/new\ntext: x');
  assert.match(await byNumber('jarvis yes'), /^Saved\. I added Atlas: new\./);
  assert.match(await byAccount('jarvis yes'), /nothing to confirm/);
  // In a group too, and there nobody else can confirm it.
  await say(LID, inGroup(LID, PN), 'jarvis save\nadd atlas/review\nwhen: 1.6');
  assert.match(await say('7777@lid', inGroup('7777@lid', NEW), 'jarvis yes'), /nothing to confirm/);
  assert.match(await say(PN, inGroup(PN, LID), 'jarvis yes'), /^Saved\. I added Atlas: review: /);
  store.close();
});

test('yes: it saves the change of somebody whose account became known only with this message', async () => {
  const { store, say, boss } = bot();
  await boss(`jarvis admin add ${PN}`);
  const inPrivate = (account, text) => say(PN, { remoteJid: PN, remoteJidAlt: account }, text, { level: 'private', chatId: PN });
  await inPrivate(undefined, 'jarvis save\nadd atlas/meeting\nwhen: 1.6');
  assert.match(await inPrivate(LID, 'jarvis yes'), /^Saved\. I added Atlas: meeting: /);
  assert.match(await inPrivate(LID, 'jarvis yes'), /nothing to confirm/);
  await inPrivate(LID, 'jarvis save\nadd atlas/visit\nwhen: 1.6');
  assert.match(await inPrivate(undefined, 'jarvis no'), /^Dropped/);
  store.close();
});

test('undo: a save is one\'s own whichever id it was sent from, and somebody else is named by the number', async () => {
  const { store, say, boss } = bot();
  await boss(`jarvis admin add ${PN}`);
  const inPrivate = (id, other) => (text) => say(id, { remoteJid: id, remoteJidAlt: other }, text, { level: 'private', chatId: id });
  const [byNumber, byAccount] = [inPrivate(PN, LID), inPrivate(LID, PN)];
  const save = async () => {
    await byAccount('jarvis save\nadd atlas/meeting\nwhen: 1.6');
    assert.match(await byAccount('jarvis yes'), /^Saved/);
  };
  for (const undo of [byNumber, byAccount]) {
    await save();
    assert.match(await undo('jarvis undo'), /^Took back the last save:\n/);
  }
  await save();
  assert.match(await boss('jarvis undo'), /^Took back the last save, made by \+40700000001:\n/);
  store.close();
});
