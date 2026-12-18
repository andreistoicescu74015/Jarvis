import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScope, sameUser } from '../src/core/scope.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createApp } from '../src/core/app.js';
import { createTestAdapter } from './helpers.js';

// --- unit: sameUser ---
test('sameUser: matches ignoring device suffix and case; empty is never equal', () => {
  assert.ok(sameUser('User:3', 'user'));
  assert.ok(sameUser('a@x', 'a@x'));
  assert.ok(sameUser('40712:3@s.whatsapp.net', '40712@s.whatsapp.net')); // device stripped, domain kept
  assert.ok(!sameUser('40712@lid', '40712@s.whatsapp.net')); // different id spaces never collide
  assert.ok(!sameUser('a', 'b'));
  assert.ok(!sameUser('', 'a'));
});

// --- unit: checkScope ---
test('checkScope: a command without a scope is open to everyone', () => {
  assert.deepEqual(checkScope(undefined, { isAdmin: false }), { ok: true });
});

test('checkScope: an admin command needs an admin', () => {
  assert.deepEqual(checkScope({ admin: true }, { isAdmin: true }), { ok: true });
  assert.deepEqual(checkScope({ admin: true }, { isAdmin: false }), { ok: false, reason: 'admins only' });
});

test('checkScope: an owner command refuses an admin', () => {
  assert.deepEqual(checkScope({ owner: true }, { isAdmin: true, isOwner: true }), { ok: true });
  assert.deepEqual(checkScope({ owner: true }, { isAdmin: true, isOwner: false }), { ok: false, reason: 'only the owner can do that' });
});

// --- integration: dispatcher enforces scope + builds ctx identity ---
async function run(text, { commands, owner, match, msg = {} }) {
  const adapter = createTestAdapter();
  const app = createApp(adapter, { handle: createDispatcher(createRegistry(commands), { owner, match }) });
  await app.start();
  await adapter.receive({ text, ...msg });
  return adapter.sent.map((s) => s.text);
}

const secret = { name: 'secret', summary: 's', scope: { admin: true }, run: () => 'top secret' };

test('dispatch: an admin command runs for an admin in every kind of chat, and for nobody else', async () => {
  for (const level of ['private', 'group', 'community']) {
    const ask = (sender) => run('jarvis secret', { commands: [secret], owner: 'boss', msg: { sender, level } });
    assert.deepEqual(await ask('boss'), ['top secret']);
    assert.deepEqual(await ask('rando'), ['Not allowed: admins only.']);
  }
});

test('dispatch: ctx carries identity (level/sender/isAdmin/isOwner)', async () => {
  let seen;
  const probe = {
    name: 'probe',
    summary: 'p',
    run: (ctx) => {
      seen = { level: ctx.level, sender: ctx.sender, isAdmin: ctx.isAdmin, isOwner: ctx.isOwner };
      return 'ok';
    },
  };
  await run('jarvis probe', { commands: [probe], owner: 'me', msg: { level: 'group', sender: 'me' } });
  assert.deepEqual(seen, { level: 'group', sender: 'me', isAdmin: true, isOwner: true });
});

test('dispatch: matching a person is injectable (LID-aware bridging)', async () => {
  const bridge = (a, b) => a === b || (a === 'pn' && b === 'lid');
  assert.deepEqual(
    await run('jarvis secret', { commands: [secret], owner: 'pn', match: bridge, msg: { sender: 'lid' } }),
    ['top secret'],
  );
});
