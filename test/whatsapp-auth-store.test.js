import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createSqliteAuthState } from '../src/whatsapp/auth-store.js';

test('auth-store: fresh creds are generated and persist across instances', () => {
  const store = createStore({ path: ':memory:' });
  const a = createSqliteAuthState(store);
  assert.ok(a.state.creds?.noiseKey); // initAuthCreds populated it
  a.saveCreds();

  const b = createSqliteAuthState(store); // new instance, same db
  assert.deepEqual(b.state.creds.noiseKey, a.state.creds.noiseKey); // round-tripped, Buffers intact
  store.close();
});

test('auth-store: signal keys round-trip (Buffers survive) and delete works', async () => {
  const store = createStore({ path: ':memory:' });
  const a = createSqliteAuthState(store);
  const value = { keyPair: { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5, 6]) } };
  await a.state.keys.set({ 'pre-key': { '1': value } });

  const b = createSqliteAuthState(store);
  const got = await b.state.keys.get('pre-key', ['1']);
  assert.ok(Buffer.isBuffer(got['1'].keyPair.public));
  assert.deepEqual([...got['1'].keyPair.public], [1, 2, 3]);

  await b.state.keys.set({ 'pre-key': { '1': null } }); // null deletes
  const c = createSqliteAuthState(store);
  const gone = await c.state.keys.get('pre-key', ['1']);
  assert.equal(gone['1'], undefined);
  store.close();
});

test('auth-store: listIds enumerates one key type, through the cache wrapper too', async () => {
  const store = createStore({ path: ':memory:' });
  const a = createSqliteAuthState(store);
  await a.state.keys.set({
    'session-memory': { m1: { secret: Buffer.from([1]) }, m2: { secret: Buffer.from([2]) } },
    'sender-key': { 'g1::u1::0': { k: 1 } },
    'sender-key-memory': { g1: { u1: true } },
    session: { 'u1.0': { s: 1 } },
  });

  const ids = async (type) => {
    const out = [];
    for await (const id of a.state.keys.listIds(type)) out.push(id);
    return out.sort();
  };
  assert.deepEqual(await ids('session-memory'), ['m1', 'm2']);
  assert.deepEqual(await ids('sender-key'), ['g1::u1::0']); // not the sender-key-memory record
  assert.deepEqual(await ids('sender-key-memory'), ['g1']);
  assert.deepEqual(await ids('pre-key'), []);
  store.close();
});

test('auth-store: clear() wipes the persisted namespace', () => {
  const store = createStore({ path: ':memory:' });
  const a = createSqliteAuthState(store);
  a.saveCreds();
  assert.ok(store.scoped('wa-auth').list().length > 0);
  a.clear();
  assert.equal(store.scoped('wa-auth').list().length, 0);
  store.close();
});

test('auth-store: keeps no record of who wrote where', async () => {
  const store = createStore({ path: ':memory:' });
  store.scoped('wa-auth').set('message-secret-old', '"x"');
  const { state } = createSqliteAuthState(store);
  await state.keys.set({ 'message-secret': { 'g@g.us_1@lid_ID': { secret: 'x' } }, session: { a: { b: 1 } } });
  const kept = store.scoped('wa-auth').list().map((e) => e.key);
  assert.deepEqual(kept.filter((k) => k !== 'creds'), ['session-a']);
  store.close();
});
