import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { adminSeedsFromEnv, createAdmins, parseAdminList, wipeKeepingAdmins } from '../src/core/admins.js';

const memory = () => createStore({ path: ':memory:' });

/** A logger that records its warnings. */
function recorder() {
  const warnings = [];
  return { warnings, log: { debug() {}, info() {}, warn: (m) => warnings.push(m), error() {} } };
}

test('parseAdminList: splits, trims, normalizes, and drops blanks, rejects and duplicates', () => {
  assert.deepEqual(parseAdminList(' a , b,, a '), ['a', 'b']);
  assert.deepEqual(parseAdminList(undefined), []);
  assert.deepEqual(parseAdminList('1,x,2', (t) => (t === 'x' ? '' : `${t}@s`)), ['1@s', '2@s']);
});

test('adminSeedsFromEnv: OWNER_JID still counts as an admin, with a deprecation warning', () => {
  const { warnings, log } = recorder();
  assert.deepEqual(adminSeedsFromEnv({ JARVIS_ADMINS: 'a,b', OWNER_JID: 'c' }, { log }), ['a', 'b', 'c']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /OWNER_JID is deprecated/);
});

test('adminSeedsFromEnv: a setting with no usable id is warned about, an empty one is not', () => {
  const { warnings, log } = recorder();
  assert.deepEqual(adminSeedsFromEnv({ JARVIS_ADMINS: 'nonsense' }, { normalize: () => '', log }), []);
  assert.deepEqual(warnings, ['JARVIS_ADMINS names no usable id']);
  assert.deepEqual(adminSeedsFromEnv({ JARVIS_ADMINS: '' }, { log }), []);
  assert.equal(warnings.length, 1);
});

test('admins: seeds are fixed, added admins persist across a restart', () => {
  const store = memory();
  const first = createAdmins({ seeds: ['boss'], store });
  assert.equal(first.isAdmin('boss'), true);
  assert.equal(first.isAdmin('ana'), false);
  assert.equal(first.add('ana', 'boss'), true);
  assert.equal(first.add('ana', 'boss'), false); // already one
  assert.equal(first.add('', 'boss'), false);
  const restarted = createAdmins({ seeds: ['boss'], store });
  assert.deepEqual(restarted.list(), [{ id: 'boss', fixed: true }, { id: 'ana', fixed: false }]);
  store.close();
});

test('admins: a fixed admin and the last admin cannot be removed', () => {
  const store = memory();
  const admins = createAdmins({ seeds: ['boss'], store });
  admins.add('ana');
  assert.equal(admins.remove('boss'), 'fixed');
  assert.equal(admins.remove('nobody'), 'missing');
  assert.equal(admins.remove('ana'), 'removed');
  assert.equal(admins.isAdmin('ana'), false);

  const unseeded = createAdmins({ store });
  unseeded.claim('ana');
  assert.equal(unseeded.remove('ana'), 'last'); // removing them would reopen `admin claim` to anyone
  unseeded.add('dan');
  assert.equal(unseeded.remove('ana'), 'removed');
  store.close();
});

test('admins: claim works once, only while there is no admin', () => {
  const store = memory();
  const admins = createAdmins({ store });
  assert.equal(admins.exists(), false);
  assert.equal(admins.claim('ana'), true);
  assert.equal(admins.claim('mallory'), false);
  assert.equal(admins.isAdmin('mallory'), false);
  assert.equal(createAdmins({ seeds: ['boss'], store: memory() }).claim('mallory'), false);
  store.close();
});

test('admins: matching is injectable, so one person is not listed under two id forms', () => {
  const same = (a, b) => a === b || [a, b].sort().join() === 'lid,pn';
  const admins = createAdmins({ match: same });
  admins.add('pn');
  assert.equal(admins.isAdmin('lid'), true);
  assert.equal(admins.add('lid'), false);
});

test('admins: without a store the list lives in memory', () => {
  const admins = createAdmins();
  admins.add('ana');
  admins.add('dan');
  assert.equal(admins.remove('ana'), 'removed');
  assert.deepEqual(admins.list(), [{ id: 'dan', fixed: false }]);
});

test('admins: an owner claimed on the old model becomes an ordinary admin, once', () => {
  const store = memory();
  store.scoped('owner-meta').set('claimed', 'ana');
  const admins = createAdmins({ seeds: ['boss'], store });
  assert.deepEqual(admins.list(), [{ id: 'boss', fixed: true }, { id: 'ana', fixed: false }]);
  assert.equal(admins.remove('ana'), 'removed');
  assert.equal(createAdmins({ seeds: ['boss'], store }).isAdmin('ana'), false); // the old slot does not bring them back
  store.close();
});

test('wipeKeepingAdmins: clears every namespace but the admin list', () => {
  const store = memory();
  createAdmins({ store }).claim('ana');
  store.scoped('activation').set('g@g.us', { by: 'ana' });
  wipeKeepingAdmins(store);
  assert.deepEqual(store.scoped('activation').list(), []);
  assert.equal(createAdmins({ store }).isAdmin('ana'), true);
  store.close();
});
