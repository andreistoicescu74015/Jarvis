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

test('whoami: tags the owner and an admin, and nobody else', async () => {
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  assert.match(await handle({ sender: 'boss' }, { store }), /\(owner\)/);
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

test('whoami: an admin looks a person up by @mention', async () => {
  const dispatch = createDispatcher(createRegistry([whoami]), { owner: 'boss' });
  const out = toPlain(await dispatch({ text: 'jarvis whoami @x', sender: 'boss', level: 'group', mentionedJid: ['55@s.whatsapp.net'] }));
  assert.match(out, /55@s\.whatsapp\.net/);
});

test('whoami: anyone may ask about themselves, and only an admin about someone else', async () => {
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lookUp = 'jarvis whoami 40712345678';
  assert.match(await handle({ sender: 'u' }, { store }), /You are u/);
  assert.match(await handle({ text: lookUp, sender: 'u' }, { store }), /Not allowed: admins only/);
  assert.match(await handle({ sender: 'u', mentionedJid: ['7@lid'] }, { store }), /Not allowed: admins only/);
  assert.match(await handle({ text: lookUp, sender: 'ana' }, { store }), /id 40712345678/);
  store.close();
});

test('whoami: a number that cannot be one is explained, and one with spaces is read', async () => {
  assert.match(await handle({ text: 'jarvis whoami 0712345678' }, { resolveUser: toUserJid }), /a phone number with its country code, such as jarvis whoami \+40 712 345 678/);
  assert.match(await handle({ text: 'jarvis whoami +40 712 345 678' }, { resolveUser: toUserJid }), /^\+40712345678 - id/);
});
