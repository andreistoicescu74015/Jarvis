import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createAdmins, ownerFromEnv, wipeKeepingAdmins } from '../src/core/admins.js';

test('ownerFromEnv: takes one id, and warns about a setting that names nobody', () => {
  const warnings = [];
  const log = { debug() {}, info() {}, warn: (m) => warnings.push(m), error() {} };
  const digits = (t) => (/^\d+$/.test(t) ? `${t}@s` : '');
  assert.equal(ownerFromEnv({ JARVIS_OWNER: ' 407 ' }, { normalize: digits, log }), '407@s');
  assert.equal(ownerFromEnv({}, { log }), '');
  assert.equal(ownerFromEnv({ JARVIS_OWNER: ' ' }, { log }), '');
  assert.deepEqual(warnings, []);
  assert.equal(ownerFromEnv({ JARVIS_OWNER: 'Ana' }, { normalize: digits, log }), '');
  assert.equal(warnings.length, 1);
});

test('admins: the owner is an admin; an admin is not the owner', () => {
  const admins = createAdmins({ owner: 'boss' });
  assert.equal(admins.add('ana', 'boss'), true);
  assert.deepEqual([admins.isOwner('boss'), admins.isAdmin('boss')], [true, true]);
  assert.deepEqual([admins.isOwner('ana'), admins.isAdmin('ana')], [false, true]);
  assert.deepEqual([admins.isOwner('u'), admins.isAdmin('u'), admins.isAdmin('')], [false, false, false]);
  assert.deepEqual(admins.list(), [{ id: 'boss', owner: true }, { id: 'ana', owner: false }]);
});

test('admins: adding and removing', () => {
  const admins = createAdmins({ owner: 'boss' });
  assert.equal(admins.add('ana', 'boss'), true);
  for (const id of ['ana', 'boss', '']) assert.equal(admins.add(id, 'boss'), false, id);
  assert.equal(admins.remove('ana'), true);
  assert.equal(admins.remove('ana'), false);
  assert.equal(admins.remove('boss'), false);
  assert.equal(admins.isAdmin('boss'), true);
});

test('admins: the claim works once, only without an owner, and survives a restart', () => {
  const store = createStore();
  const admins = createAdmins({ store });
  assert.equal(admins.hasOwner(), false);
  assert.equal(admins.claim('ana'), true);
  assert.equal(admins.claim('mallory'), false);
  admins.add('dan', 'ana');
  const restarted = createAdmins({ store });
  assert.equal(restarted.isOwner('ana'), true);
  assert.equal(restarted.isAdmin('dan'), true);
  assert.equal(createAdmins({ owner: 'boss' }).claim('mallory'), false);
  store.close();
});

test('admins: the setting replaces a claimed owner for good', () => {
  const store = createStore();
  createAdmins({ store }).claim('ana');
  const set = createAdmins({ owner: 'boss', store });
  assert.deepEqual([set.isOwner('boss'), set.isAdmin('ana')], [true, false]);
  assert.equal(createAdmins({ store }).hasOwner(), false); // the old claim does not come back
  store.close();
});

test('admins: matching is injectable, so one person is not listed under two id forms', () => {
  const same = (a, b) => a === b || [a, b].sort().join() === 'lid,pn';
  const admins = createAdmins({ owner: 'boss', match: same });
  admins.add('pn', 'boss');
  assert.equal(admins.isAdmin('lid'), true);
  assert.equal(admins.add('lid', 'boss'), false);
  assert.equal(admins.remove('lid'), true);
  assert.equal(createAdmins({ owner: 'pn', match: same }).isOwner('lid'), true);
});

test('admins: an admin who becomes the owner is listed once', () => {
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  assert.deepEqual(createAdmins({ owner: 'ana', store }).list(), [{ id: 'ana', owner: true }]);
  store.close();
});

test('wipeKeepingAdmins: clears everything but the owner and the admins', () => {
  const store = createStore();
  const admins = createAdmins({ store });
  admins.claim('ana');
  admins.add('dan', 'ana');
  store.scoped('schedules').set('s1', { text: 'x' });
  wipeKeepingAdmins(store);
  assert.deepEqual(store.scoped('schedules').list(), []);
  assert.deepEqual(createAdmins({ store }).list().map((a) => a.id), ['ana', 'dan']);
  store.close();
});
