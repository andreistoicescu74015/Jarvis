/**
 * Which messages have been handled, so that one that WhatsApp delivers again, also after a restart, does not
 * run twice: a second `undo` would take back another change.
 *
 * @param {import('../store/index.js').ScopedStore} kv
 * @param {{ now?: () => number, keepMs?: number }} [opts]  `keepMs`: longer than an old message is accepted.
 */
export function createHandled(kv, { now = () => Date.now(), keepMs = 60 * 60_000 } = {}) {
  return {
    /** @param {string | undefined} id @returns {boolean} whether this is the first time. */
    first(id) {
      if (!id) return true;
      if (kv.has(id)) return false;
      for (const { key, value } of kv.list()) if (now() - value > keepMs) kv.delete(key);
      kv.set(id, now());
      return true;
    },
  };
}
