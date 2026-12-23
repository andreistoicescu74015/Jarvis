import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createAdmins, ownerFromEnv, wipeKeepingRoles } from '../src/core/admins.js';

test('ownerFromEnv: takes one id, and a setting that names nobody locks the role', () => {
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (m) => errors.push(m) };
  const digits = (t) => (/^\d+$/.test(t) ? `${t}@s` : '');
  assert.deepEqual(ownerFromEnv({ JARVIS_OWNER: ' 407 ' }, { normalize: digits, log }), { owner: '407@s', locked: false });
  for (const env of [{}, { JARVIS_OWNER: ' ' }]) assert.deepEqual(ownerFromEnv(env, { log }), { owner: '', locked: false });
  assert.deepEqual(errors, []);
  const typo = ownerFromEnv({ JARVIS_OWNER: 'Ana' }, { normalize: digits, log });
  assert.equal(errors.length, 1);
  const admins = createAdmins(typo);
  assert.deepEqual([admins.hasOwner(), admins.claim('mallory'), admins.isOwner('mallory')], [true, false, false]);
});

test('admins: the owner is an admin; an admin is not the owner', () => {
  const admins = createAdmins({ owner: 'boss' });
  assert.equal(admins.add('ana', 'boss'), true);
  assert.deepEqual([admins.isOwner('boss'), admins.isAdmin('boss')], [true, true]);
  assert.deepEqual([admins.isOwner('ana'), admins.isAdmin('ana')], [false, true]);
  assert.deepEqual([admins.isOwner('u'), admins.isAdmin('u'), admins.isAdmin('')], [false, false, false]);
  assert.deepEqual(admins.list().map(({ id, owner }) => [id, owner]), [['boss', true], ['ana', false]]);
});

test('admins: the list says since when, and who has never written', () => {
  const store = createStore();
  const account = (id) => ({ ana: 'ana@lid' })[id] ?? '';
  const admins = createAdmins({ owner: 'boss', store, accountOf: account, now: () => 1000 });
  for (const id of ['ana', 'dan', 'eva']) admins.add(id, 'boss');
  const unused = () => createAdmins({ owner: 'boss', store }).list().filter((a) => !a.owner && !a.used).map((a) => a.id); // also after a restart
  assert.deepEqual(admins.list().map((a) => a.at), [undefined, 1000, 1000, 1000]);
  assert.deepEqual(unused(), ['ana', 'dan', 'eva']);
  admins.wrote('ana'); // with an account that is known
  admins.wrote('dan'); // and without
  admins.wrote('guest');
  assert.deepEqual(['ana', 'dan'].map((id) => store.scoped('admins').get(id)), [{ by: 'boss', at: 1000, account: 'ana@lid' }, { by: 'boss', at: 1000, used: true }]);
  assert.deepEqual(unused(), ['eva']);
  assert.equal(admins.add('eva', 'boss'), false); // typed again, and that is no message from eva
  assert.deepEqual(unused(), ['eva']);
  store.close();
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

test('admins: the setting replaces a claimed owner, and is remembered when it gets lost', () => {
  const store = createStore();
  createAdmins({ store }).claim('ana');
  const set = createAdmins({ owner: 'boss', store });
  assert.deepEqual([set.isOwner('boss'), set.isAdmin('ana')], [true, false]);
  const lost = createAdmins({ store }); // an .env that was emptied by accident
  assert.deepEqual([lost.isOwner('boss'), lost.claim('mallory')], [true, false]);
  const mistyped = createAdmins({ locked: true, store }); // a setting that names nobody
  assert.deepEqual([mistyped.isOwner('boss'), mistyped.claim('mallory')], [false, false]);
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

test('wipeKeepingRoles: clears everything but the owner and the admins', () => {
  const store = createStore();
  const admins = createAdmins({ store });
  admins.claim('ana');
  admins.add('dan', 'ana');
  store.scoped('notes').set('n1', { text: 'x' });
  wipeKeepingRoles(store);
  assert.deepEqual(store.scoped('notes').list(), []);
  assert.deepEqual(createAdmins({ store }).list().map((a) => a.id), ['ana', 'dan']);
  store.close();
});
