import { sameUser } from './scope.js';
import { nullLogger } from './log.js';

/**
 * Who may do what. There is one owner, and any number of admins. An admin manages the information, in
 * every chat; the owner may do the same, and alone chooses the admins, stops the bot, unlinks it or deletes
 * its data. Everyone else gets the read-only commands.
 *
 * The owner is the `JARVIS_OWNER` setting, or else whoever sent `admin claim` first; a claim is stored
 * and survives restarts. The admins are stored in the `admins` namespace (id -> { by, at }).
 *
 * Matching is injectable (`match`) so a platform can bridge its id forms (WhatsApp maps LID <-> phone).
 * Without a store everything lives in memory only.
 */

const ADMINS = 'admins';
const OWNER = 'owner'; // one entry, `id`: the owner who claimed the role

/**
 * The owner named by the environment, or ''. A setting that names nobody is warned about, because it
 * leaves `admin claim` open to anyone.
 *
 * @param {Record<string, string | undefined>} env
 * @param {{ normalize?: (token: string) => string, log?: import('./log.js').Logger }} [opts]
 *   `normalize` turns what was typed into an id of the platform, or '' when it cannot be one.
 * @returns {string}
 */
export function ownerFromEnv(env, { normalize = (t) => t, log = nullLogger } = {}) {
  const typed = String(env.JARVIS_OWNER ?? '').trim();
  const id = typed && normalize(typed);
  if (typed && !id) log.warn('JARVIS_OWNER is not a phone number with its country code, nor a WhatsApp id');
  return id;
}

/**
 * Wipe the whole store but keep the owner and the admins (`reset all`). Losing them would let the first
 * stranger who sends `admin claim` after the restart take Jarvis over.
 *
 * @param {import('../store/index.js').Store} store
 * @returns {number} entries deleted by the wipe.
 */
export function wipeKeepingAdmins(store) {
  return store.transaction(() => {
    const kept = [ADMINS, OWNER].map((ns) => [store.scoped(ns), store.scoped(ns).list()]);
    const cleared = store.clearAll();
    for (const [kv, entries] of kept) for (const { key, value } of entries) kv.set(key, value);
    return cleared;
  });
}

/** A Map behind the scoped-store shape, for a dispatcher run without a store (tests, bare CLI). */
function memoryKv() {
  const map = new Map();
  return {
    get: (key) => map.get(key),
    set: (key, value) => map.set(key, value),
    delete: (key) => map.delete(key),
    list: () => [...map].map(([key, value]) => ({ key, value })),
  };
}

/**
 * @param {{
 *   owner?: string,
 *   match?: (a: string, b: string) => boolean,
 *   store?: import('../store/index.js').Store,
 *   now?: () => number,
 * }} [opts]  `owner`: the one from the environment.
 */
export function createAdmins({ owner: fixed = '', match = sameUser, store, now = () => Date.now() } = {}) {
  const kv = store ? store.scoped(ADMINS) : memoryKv();
  const claimed = store ? store.scoped(OWNER) : memoryKv();
  // The setting wins for good: a claim left in the store would come back the day the setting is removed.
  if (fixed) claimed.delete('id');

  const owner = () => fixed || claimed.get('id') || '';
  const isOwner = (id) => !!id && !!owner() && match(owner(), id);
  const added = () => kv.list().map((e) => e.key);

  /** Whether `id` is an admin; the owner is one. */
  const isAdmin = (id) => !!id && (isOwner(id) || added().some((s) => match(s, id)));

  /** The owner first, then the admins. */
  const list = () => [
    ...(owner() ? [{ id: owner(), owner: true }] : []),
    ...added().filter((id) => !isOwner(id)).map((id) => ({ id, owner: false })),
  ];

  /** Add an admin. @returns {boolean} false when `id` is empty or already an admin. */
  function add(id, by) {
    if (!id || isAdmin(id)) return false;
    kv.set(id, { by, at: now() });
    return true;
  }

  /** Remove an admin. @returns {boolean} false when `id` is not one; the owner is not removed. */
  function remove(id) {
    const hits = added().filter((s) => match(s, id));
    for (const key of hits) kv.delete(key);
    return hits.length > 0;
  }

  /** Make `id` the owner, only while there is none. @returns {boolean} whether it took. */
  function claim(id) {
    if (!id || owner()) return false;
    claimed.set('id', id);
    return true;
  }

  return { hasOwner: () => !!owner(), isOwner, isAdmin, list, add, remove, claim };
}
