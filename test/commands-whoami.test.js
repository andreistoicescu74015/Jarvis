import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createAdmins } from '../src/core/admins.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import { toUserJid } from '../src/whatsapp/identity.js';
import whoami from '../src/commands/whoami.js';

const handle = (over = {}, opts = {}) => {
  const sender = over.sender ?? 'boss';
  const dispatch = createDispatcher(createRegistry([whoami]), { owner: 'boss', ...opts });
  return dispatch({ text: 'jarvis whoami', sender, level: 'private', ...over }).then(toPlain);
};

test('whoami: shows the friendly phone number AND the normalized jid for a WhatsApp user', async () => {
  const out = await handle({ sender: '40712345678@s.whatsapp.net', level: 'group' });
  assert.match(out, /You are \+40712345678/); // friendly form, for reading
  assert.match(out, /40712345678@s\.whatsapp\.net/); // the normalized jid, to copy into JARVIS_OWNER
});

test('whoami: shows the bare id plus the lid for a LID, and the raw value when already friendly', async () => {
  const lid = await handle({ sender: '5678@lid' });
  assert.match(lid, /You are 5678/); // friendly bare id
  assert.match(lid, /5678@lid/); // the normalized lid jid, exposed for an admin to copy
  assert.match(await handle({ sender: 'cli-user' }), /You are cli-user/);
});

test('whoami: in a private chat the id is the phone number when it is known, because the owner is set by it', async () => {
  const resolveUser = (id) => (id === '5678@lid' ? '40712345678@s.whatsapp.net' : id);
  assert.equal(await handle({ sender: '5678@lid' }, { resolveUser }), 'You are +40712345678. You can ask me, but not change what I know. Your id: 40712345678@s.whatsapp.net.');
  assert.equal(await handle({ sender: '9999@lid' }, { resolveUser }), 'You are 9999. You can ask me, but not change what I know. Your id: 9999@lid.');
  assert.equal(await handle({ sender: '5678@lid', level: 'group' }, { resolveUser }), 'You are 5678. You can ask me, but not change what I know. Your id: 5678@lid.'); // the number is not for the group
});

test('whoami: tags the owner and an admin, and nobody else', async () => {
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  assert.equal(await handle({ sender: 'boss' }, { store }), 'You are boss (owner). Your id: boss.');
  assert.match(await handle({ sender: 'ana' }, { store }), /\(admin\)/);
  assert.doesNotMatch(await handle({ sender: 'u', isAdmin: true }, { store }), /admin|owner/);
  store.close();
});

test('whoami: an admin looks a person up by number (resolved to the canonical id)', async () => {
  const dispatch = createDispatcher(createRegistry([whoami]), { owner: 'boss', resolveUser: toUserJid });
  const out = toPlain(await dispatch({ text: 'jarvis whoami 40712345678', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /\+40712345678/); // friendly form
  assert.match(out, /40712345678@s\.whatsapp\.net/); // the canonical id
});

test('whoami: an admin looks a person up by @mention, and a group does not see the phone number', async () => {
  const resolveUser = (id) => (id === '55@lid' ? '40733333333@s.whatsapp.net' : id);
  const ask = (level, mentioned) => handle({ text: 'jarvis whoami @55', level, mentionedJid: [mentioned] }, { resolveUser });
  assert.equal(await ask('group', '55@lid'), '55. Id: 55@lid.');
  assert.equal(await ask('group', '40733333333@s.whatsapp.net'), 'I show that phone number only in a private chat.');
  assert.equal(await ask('private', '55@lid'), '+40733333333, not an admin. Id: 40733333333@s.whatsapp.net.');
  const typed = (level) => handle({ text: 'jarvis whoami 55@lid', level }, { resolveUser });
  assert.equal(await typed('group'), '55. Id: 55@lid.');
  assert.equal(await typed('private'), '+40733333333, not an admin. Id: 40733333333@s.whatsapp.net.');
});

test('whoami: anyone may ask about themselves, and only an admin about someone else', async () => {
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lookUp = 'jarvis whoami 40712345678';
  assert.match(await handle({ sender: 'u' }, { store }), /You are u/);
  assert.match(await handle({ text: lookUp, sender: 'u' }, { store }), /^Only my admins can look somebody else up\.$/);
  assert.match(await handle({ sender: 'u', mentionedJid: ['7@lid'] }, { store }), /^Only my admins can look somebody else up\.$/);
  assert.match(await handle({ text: lookUp, sender: 'ana' }, { store }), /^40712345678, not an admin\. Id: 40712345678\.$/);
  store.close();
});

test('whoami: whether somebody else is an admin is said only in a private chat', async () => {
  const store = createStore();
  createAdmins({ owner: '40700000001', store }).add('40712345678', '40700000001');
  const ask = (level, who) => handle({ text: `jarvis whoami ${who}`, sender: '40700000001', level }, { store, owner: '40700000001' });
  assert.equal(await ask('private', '40700000001'), '40700000001 (owner). Id: 40700000001.');
  assert.equal(await ask('private', '40712345678'), '40712345678 (admin). Id: 40712345678.');
  assert.equal(await ask('group', '40712345678'), '40712345678. Id: 40712345678.');
  store.close();
});

test('whoami: a number that cannot be one is explained, and one with spaces is read', async () => {
  assert.match(await handle({ text: 'jarvis whoami 0712345678' }, { resolveUser: toUserJid }), /a phone number with its country code, such as jarvis whoami \+40 712 345 678/);
  assert.match(await handle({ text: 'jarvis whoami +40 712 345 678' }, { resolveUser: toUserJid }), /^\+40712345678, not an admin\. Id: /);
});
