import { initAuthCreds, BufferJSON, proto, makeCacheableSignalKeyStore } from 'baileys';
import { socketLogger } from './socket-logger.js';

/**
 * Persist Baileys auth state in our SQLite store - NEVER the file-based demo
 * `useMultiFileAuthState`. Creds and Signal keys are serialized with Baileys'
 * `BufferJSON` (so Buffers survive) and kept as values in a dedicated KV
 * namespace, reusing the store engine + migrations with no new schema.
 *
 * The `message-secret` keys are not kept: Baileys stores one for every message of every chat, to read later
 * edits and votes, and the file would say who wrote where and when. Jarvis reads neither.
 *
 * @param {import('../store/index.js').Store} store  A store (typically its own db file).
 * @param {{ namespace?: string, logger?: any }} [opts]
 * @returns {{ state: { creds: any, keys: any }, saveCreds: () => void, clear: () => void }}
 */
export function createSqliteAuthState(store, { namespace = 'wa-auth', logger = socketLogger() } = {}) {
  const kv = store.scoped(namespace);

  const write = (name, value) => kv.set(name, JSON.stringify(value, BufferJSON.replacer));
  const read = (name) => {
    const raw = kv.get(name);
    return raw == null ? undefined : JSON.parse(/** @type {string} */ (raw), BufferJSON.reviver);
  };

  const creds = read('creds') ?? initAuthCreds();
  const isSkipped = (type) => type === 'message-secret';
  store.transaction(() => {
    for (const { key } of kv.list()) if (key.startsWith('message-secret-')) kv.delete(key);
  });

  /** Raw signal key store: Baileys reads/writes keys by `{type}-{id}`. */
  const keys = {
    /** @param {string} type @param {string[]} ids */
    get(type, ids) {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const id of ids) {
        let value = read(`${type}-${id}`);
        if (type === 'app-state-sync-key' && value) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value);
        }
        out[id] = value;
      }
      return out;
    },
    /** @param {Record<string, Record<string, unknown>>} data */
    set(data) {
      // All of it or nothing: half of a key update would break the session.
      store.transaction(() => {
        for (const type of Object.keys(data)) {
          if (isSkipped(type)) continue;
          for (const [id, value] of Object.entries(data[type])) {
            if (value) write(`${type}-${id}`, value);
            else kv.delete(`${type}-${id}`);
          }
        }
      });
    },
    /**
     * Ids-only enumeration of one key type. Baileys uses it to enumerate sessions.
     * `sender-key-` is also the start of `sender-key-memory-`, so that type's keys are skipped.
     *
     * @param {string} type
     */
    async *listIds(type) {
      const prefix = `${type}-`;
      for (const { key } of kv.list()) {
        if (!key.startsWith(prefix)) continue;
        if (type === 'sender-key' && key.startsWith('sender-key-memory-')) continue;
        yield key.slice(prefix.length);
      }
    },
  };

  return {
    state: { creds, keys: makeCacheableSignalKeyStore(keys, logger) },
    saveCreds() {
      write('creds', creds);
    },
    clear() {
      store.transaction(() => {
        for (const { key } of kv.list()) kv.delete(key);
      });
    },
  };
}
