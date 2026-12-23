import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { migrate } from './migrations.js';
import { createKv } from './kv.js';
import { createKb, wipeKb } from './kb.js';

/**
 * Open the store: connect `node:sqlite`, apply migrations, expose a namespaced KV, the knowledge
 * base and a transaction helper. All SQL lives under `src/store` so the engine stays
 * swappable. The engine is synchronous - fine for a single-account bot.
 *
 * @param {{ path?: string }} [opts]  Database path; defaults to in-memory.
 * @returns {Store}
 *
 * @typedef {Object} Store
 * @property {ReturnType<typeof createKv>} kv                 Raw namespaced KV.
 * @property {ReturnType<typeof createKb>} kb                 Knowledge base: keyword graph, entries, batches.
 * @property {<T>(fn: () => T) => T} transaction             Run fn atomically (all-or-nothing); re-entrant.
 * @property {(ns: string) => ScopedStore} scoped            A KV view bound to one namespace.
 * @property {() => number} clearAll                        Delete every KV entry and the whole knowledge base.
 * @property {(path: string) => Promise<number>} copyTo      Copy the database into a file while it is in use. On Node 24 a
 *   write in the middle of it can make it fail; Node 26 waits for the write and goes on.
 * @property {() => void} close
 *
 * @typedef {Object} ScopedStore
 * @property {(key: string) => unknown} get
 * @property {(key: string, value: unknown) => void} set
 * @property {(key: string) => boolean} has
 * @property {(key: string) => boolean} delete
 * @property {() => { key: string, value: unknown }[]} list
 */
export function createStore({ path = ':memory:' } = {}) {
  // node:sqlite opens the file but will not create its parent directory, so a
  // fresh checkout (where `data/` is gitignored) would fail on first run.
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  // WAL is markedly more crash-resilient for a long-running unattended writer (a crash mid-write
  // can't corrupt the main db file), and busy_timeout makes a momentary lock wait instead of
  // throwing SQLITE_BUSY. WAL is a harmless no-op on an in-memory db (tests stay on the default).
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  // Deleted rows are overwritten. Otherwise their text stays in the file after a wipe, and in every copy of it.
  db.exec('PRAGMA secure_delete = ON;');
  migrate(db);
  const kv = createKv(db);

  // Atomic, all-or-nothing writes. Re-entrant: a nested call joins the open transaction (so a
  // compound op that calls another transactional op stays one unit), and a throw rolls back the
  // whole thing - so a crash or a thrown error can never leave a multi-write half-applied.
  let depth = 0;
  function transaction(fn) {
    if (depth > 0) return fn(); // already inside a transaction: join it
    depth += 1;
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK'); // SQLite has already done it when the disk is full
      throw err;
    } finally {
      depth -= 1;
    }
  }

  const kb = createKb(db, { transaction, now: () => Date.now() });

  return {
    kv,
    kb,
    transaction,
    clearAll: () => transaction(() => kv.clearAll() + wipeKb(db)),
    scoped(ns) {
      return {
        get: (key) => kv.get(ns, key),
        set: (key, value) => kv.set(ns, key, value),
        has: (key) => kv.has(ns, key),
        delete: (key) => kv.delete(ns, key),
        list: () => kv.list(ns),
      };
    },
    copyTo: (path) => backup(db, path),
    close() {
      db.close();
    },
  };
}
