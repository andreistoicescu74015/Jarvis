import { sameUser } from './scope.js';
import { nullLogger } from './log.js';

/**
 * Jarvis admins: the only role. An admin may run every command in every chat; everyone else gets
 * the read-only ones. The list has two parts:
 *
 * - fixed admins (seeds), given at startup: the `JARVIS_ADMINS` setting and the deprecated
 *   `OWNER_JID`. They cannot be removed from chat.
 * - added admins, kept in the `admins` namespace (id -> { by, at }) and managed with `admin add`,
 *   `admin remove` and the bootstrap `admin claim`.
 *
 * Matching is injectable (`match`) so a platform can bridge its id forms (WhatsApp maps LID <-> phone).
 * Without a store the added admins live in memory only.
 */

const NS = 'admins';
const LEGACY_NS = 'owner-meta'; // the old single-owner slot; its `claimed` key is moved into NS once

/**
 * Split a comma-separated admin setting into ids. Each entry goes through `normalize` (the platform
 * turns a phone number into its id form there); blank entries and entries it rejects ('') are
 * skipped, and duplicates are dropped.
 *
 * @param {string | undefined} value
 * @param {(token: string) => string} [normalize]
 * @returns {string[]}
 */
export function parseAdminList(value, normalize = (t) => t) {
  const out = [];
  for (const raw of String(value ?? '').split(',')) {
    const token = raw.trim();
    if (!token) continue;
    const id = normalize(token);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * The fixed admins named by the environment: `JARVIS_ADMINS`, plus `OWNER_JID` (deprecated, read as
 * one more seed with a warning so an existing configuration keeps working). A `JARVIS_ADMINS` with no
 * usable id is warned about, because it leaves `admin claim` open to anyone.
 *
 * @param {Record<string, string | undefined>} env
 * @param {{ normalize?: (token: string) => string, log?: import('./log.js').Logger }} [opts]
 * @returns {string[]}
 */
export function adminSeedsFromEnv(env, { normalize = (t) => t, log = nullLogger } = {}) {
  const seeds = parseAdminList(env.JARVIS_ADMINS, normalize);
  if (!seeds.length && String(env.JARVIS_ADMINS ?? '').trim()) log.warn('JARVIS_ADMINS names no usable id');
  if (String(env.OWNER_JID ?? '').trim()) {
    log.warn('OWNER_JID is deprecated: list the admins in JARVIS_ADMINS instead');
    for (const id of parseAdminList(env.OWNER_JID, normalize)) if (!seeds.includes(id)) seeds.push(id);
  }
  return seeds;
}

/**
 * Wipe the whole store but keep the added admins (`reset all`). Losing them would leave Jarvis with no
 * admin after the restart, and the first stranger to send `admin claim` would take it over.
 *
 * @param {import('../store/index.js').Store} store
 * @returns {number} entries deleted by the wipe.
 */
export function wipeKeepingAdmins(store) {
  return store.transaction(() => {
    const admins = store.scoped(NS).list();
    const cleared = store.clearAll();
    for (const { key, value } of admins) store.scoped(NS).set(key, value);
    return cleared;
  });
}

/** A Map behind the scoped-store shape, for a dispatcher run without a store (tests, bare CLI). */
function memoryKv() {
  const map = new Map();
  return {
    set: (key, value) => map.set(key, value),
    delete: (key) => map.delete(key),
    list: () => [...map].map(([key, value]) => ({ key, value })),
  };
}

/**
 * @param {{
 *   seeds?: string[],
 *   match?: (a: string, b: string) => boolean,
 *   store?: import('../store/index.js').Store,
 *   now?: () => number,
 * }} [opts]
 */
export function createAdmins({ seeds = [], match = sameUser, store, now = () => Date.now() } = {}) {
  const kv = store ? store.scoped(NS) : memoryKv();
  const fixed = seeds.filter(Boolean).map(String);

  const added = () => kv.list().map((e) => e.key);
  const isFixed = (id) => fixed.some((s) => match(s, id));

  /** Whether `id` is an admin, fixed or added. */
  const isAdmin = (id) => !!id && (isFixed(id) || added().some((s) => match(s, id)));

  // An owner claimed before Jarvis had an admin list becomes an added admin, so a running deployment
  // keeps its manager and `admin remove` works on them.
  const legacy = store?.scoped(LEGACY_NS);
  const claimed = legacy?.get('claimed');
  if (typeof claimed === 'string' && claimed) {
    store.transaction(() => {
      add(claimed);
      legacy.delete('claimed');
    });
  }

  /** Whether Jarvis has any admin at all (the bootstrap `admin claim` works only while it has none). */
  const exists = () => fixed.length > 0 || added().length > 0;

  /** Every admin, fixed ones first. */
  const list = () => [...fixed.map((id) => ({ id, fixed: true })), ...added().map((id) => ({ id, fixed: false }))];

  /**
   * Add an admin. @returns {boolean} false when `id` is empty or already an admin.
   */
  function add(id, by = '') {
    if (!id || isAdmin(id)) return false;
    kv.set(String(id), { by, at: now() });
    return true;
  }

  /**
   * Make `id` the first admin, only while there is none. @returns {boolean} whether it took.
   */
  function claim(id) {
    if (!id || exists()) return false;
    return add(id, id);
  }

  /**
   * Remove an added admin. A fixed admin is refused, and so is the last admin: with none left, the
   * next person to DM `admin claim` would take Jarvis over.
   *
   * @returns {'removed' | 'fixed' | 'missing' | 'last'}
   */
  function remove(id) {
    if (isFixed(id)) return 'fixed';
    const hits = added().filter((s) => match(s, id));
    if (!hits.length) return 'missing';
    if (fixed.length + added().length - hits.length === 0) return 'last';
    for (const key of hits) kv.delete(key);
    return 'removed';
  }

  return { isAdmin, exists, list, add, claim, remove };
}
