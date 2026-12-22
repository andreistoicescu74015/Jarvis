import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createLogger } from '../src/core/log.js';
import { wipeKeepingRoles } from '../src/core/admins.js';
import { createStore } from '../src/store/index.js';
import { createDailyCopy } from '../src/store/daily-copy.js';

const HOUR = 3_600_000;

/** A database in a folder of its own, and the daily copy of it with a clock that the test sets. */
function setup(t) {
  const base = mkdtempSync(join(tmpdir(), 'jarvis-copy-'));
  const dir = join(base, 'backups');
  const store = createStore({ path: join(base, 'jarvis.db') });
  t.after(() => {
    store.close();
    rmSync(base, { recursive: true, force: true });
  });
  const lines = [];
  const clock = { now: new Date(2026, 11, 22, 9).getTime() };
  const daily = (from = store) => createDailyCopy({ store: from, dir, log: createLogger({ sink: (line) => lines.push(line) }), now: () => clock.now });
  return { dir, store, clock, daily, lines, day: (n) => { clock.now = new Date(2026, 11, n, 9).getTime(); }, files: () => readdirSync(dir).sort() };
}

const save = (store, text) =>
  store.kb.batch({ by: 'ana', chatId: 'gA', source: text }, (tx) => {
    tx.ensureNode({ key: 'atlas/meeting', kind: 'topic', label: 'Meeting' });
    return tx.add('atlas/meeting', { kind: 'info', text });
  });

/** The texts of the entries in a copy, which has to be a sound database. */
function textsIn(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  db.close();
  const copy = createStore({ path });
  const texts = copy.kb.heads().map((entry) => entry.text);
  copy.close();
  return texts;
}

test('daily copy: has the date of the local day and the data of that moment, and a wipe leaves it alone', async (t) => {
  const { TZ } = process.env;
  process.env.TZ = 'Europe/Bucharest';
  t.after(() => {
    if (TZ === undefined) delete process.env.TZ;
    else process.env.TZ = TZ;
  });
  const { dir, store, clock, daily, files } = setup(t);
  clock.now = Date.UTC(2026, 11, 21, 22, 30); // half past midnight on the 22nd in Bucharest
  save(store, 'before');
  await daily().copy();
  assert.deepEqual(files(), ['jarvis-2026-12-22.db']);
  save(store, 'after');
  wipeKeepingRoles(store);
  assert.deepEqual(textsIn(join(dir, 'jarvis-2026-12-22.db')), ['before']);
});

test('daily copy: one a day, also when the bot starts many times', async (t) => {
  const { dir, store, daily, files } = setup(t);
  save(store, 'morning');
  await daily().copy();
  save(store, 'evening');
  await daily().copy(); // a new one, as after a restart
  assert.deepEqual(files(), ['jarvis-2026-12-22.db']);
  assert.deepEqual(textsIn(join(dir, 'jarvis-2026-12-22.db')), ['morning']);
});

test('daily copy: a bot that keeps running makes the one of the next day', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { daily, day, files } = setup(t);
  await daily().start();
  assert.deepEqual(files(), ['jarvis-2026-12-22.db']);
  day(23);
  t.mock.timers.tick(HOUR);
  for (const end = Date.now() + 5000; files().at(-1) !== 'jarvis-2026-12-23.db' && Date.now() < end; ) await new Promise((r) => setImmediate(r));
  assert.deepEqual(files(), ['jarvis-2026-12-22.db', 'jarvis-2026-12-23.db']);
});

test('daily copy: what a copy that was cut off left behind is not taken for a copy, and goes', async (t) => {
  const { dir, store, daily, files } = setup(t);
  save(store, 'kept');
  mkdirSync(dir);
  writeFileSync(join(dir, 'unfinished.db'), 'half of a database');
  writeFileSync(join(dir, 'unfinished.db-journal'), 'the journal of that half');
  await daily().copy();
  assert.deepEqual(files(), ['jarvis-2026-12-22.db']);
  assert.deepEqual(textsIn(join(dir, 'jarvis-2026-12-22.db')), ['kept']);
});

test('daily copy: the 15th takes the place of the oldest, and no other file is deleted', async (t) => {
  const { dir, daily, day, files } = setup(t);
  mkdirSync(dir);
  const others = ['jarvis-2020-01-01.db-wal', 'jarvis-2020-01-01.db.old', 'jarvis-20200101-120000.tar.gz', 'my-jarvis-2020-01-01.db', 'notes.txt'];
  for (const name of others) writeFileSync(join(dir, name), '');
  const { copy } = daily();
  const days = Array.from({ length: 15 }, (_, i) => i + 1);
  const names = days.map((n) => `jarvis-2026-12-${String(n).padStart(2, '0')}.db`);
  for (const n of days.slice(0, 14)) {
    day(n);
    await copy();
  }
  assert.deepEqual(files(), [...names.slice(0, 14), ...others].sort());
  day(15);
  await copy();
  assert.deepEqual(files(), [...names.slice(1), ...others].sort());
  assert.equal(daily().last(), '2026-12-15');
});

test('daily copy: one from a clock that was ahead takes no place, and a clock that is behind deletes nothing', async (t) => {
  const { dir, clock, daily, day, files } = setup(t);
  mkdirSync(dir);
  const good = Array.from({ length: 14 }, (_, i) => `jarvis-2026-12-${i + 10}.db`);
  for (const name of [...good.slice(0, 13), 'jarvis-2099-05-05.db']) writeFileSync(join(dir, name), '');
  day(23);
  await daily().copy();
  assert.deepEqual(files(), [...good, 'jarvis-2099-05-05.db']);
  assert.equal(daily().last(), '2026-12-23');
  clock.now = new Date(1970, 0, 2).getTime();
  await daily().copy();
  assert.deepEqual(files(), ['jarvis-1970-01-02.db', ...good, 'jarvis-2099-05-05.db']);
});

test('daily copy: one that fails deletes nothing, is logged once a day and is tried again', async (t) => {
  const { dir, store, daily, day, files, lines } = setup(t);
  mkdirSync(dir);
  const old = Array.from({ length: 14 }, (_, i) => `jarvis-2026-11-${i + 10}.db`);
  for (const name of old) writeFileSync(join(dir, name), '');
  let full = true;
  const disk = {
    copyTo: async (path) => {
      if (!full) return store.copyTo(path);
      writeFileSync(path, 'half');
      throw new Error('database or disk is full');
    },
  };
  const { copy } = daily(disk);
  for (let hour = 0; hour < 3; hour++) await copy();
  assert.deepEqual(files(), old);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\[error\] the daily copy failed.*database or disk is full/);
  day(23);
  await copy();
  assert.equal(lines.length, 2);
  full = false;
  await copy();
  assert.deepEqual(files(), [...old.slice(1), 'jarvis-2026-12-23.db']);
});

test('daily copy: a folder that cannot be written does not stop the bot', async (t) => {
  const { dir, daily, lines } = setup(t);
  assert.equal(daily().last(), undefined); // no folder yet
  writeFileSync(dir, 'a file where the folder should be');
  assert.equal(daily().last(), undefined);
  await daily().copy(); // a rejection here would end the process
  assert.match(lines[0], /\[error\] the daily copy failed/);
});
