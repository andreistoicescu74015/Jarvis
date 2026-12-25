import { sameUser } from './scope.js';
import { nullLogger } from './log.js';

/**
 * Who may do what. There is one owner, and any number of admins. An admin manages the information, in
 * every chat; the owner may do the same, and alone chooses the admins, stops the bot, unlinks it or deletes
 * its data. Everyone else can ask questions, and use `help`, `whoami` and `ping`.
 *
 * The owner is the `JARVIS_OWNER` setting, or else whoever sent `admin claim` first. It is stored, so that a
 * setting that gets lost does not leave the bot to the next person who claims it.
 *
 * An admin is added by an id of the platform, usually a phone number, and the role then belongs to the account
 * that first uses it (`accountOf`): a number that changes hands does not bring the role to its new owner.
 */

const ADMINS = 'admins'; // id -> { by, at, account }, or `used` when somebody wrote whose account is not known
const OWNER = 'owner'; // one entry, `id`
const KEPT = [ADMINS, OWNER, 'wa-identity', 'handled']; // what a wipe leaves: roles, how people are recognized, and what was handled

/**
 * The owner named by the environment. A setting that names nobody locks the role: nobody can claim it, and
 * nobody is the owner until the setting is corrected.
 *
 * @param {Record<string, string | undefined>} env
 * @param {{ normalize?: (token: string) => string, log?: import('./log.js').Logger }} [opts]
 *   `normalize` turns what was typed into an id of the platform, or '' when it cannot be one.
 * @returns {{ owner: string, locked: boolean }}
 */
export function ownerFromEnv(env, { normalize = (t) => t, log = nullLogger } = {}) {
  const typed = String(env.JARVIS_OWNER ?? '').trim();
  const owner = typed && normalize(typed);
  const locked = !!typed && !owner;
  if (locked) log.error('JARVIS_OWNER is not a phone number with its country code, such as 40712345678, so nobody is the owner');
  return { owner, locked };
}

/**
 * Wipe the store but keep the roles (`reset all`). Losing them would let the first stranger who sends
 * `admin claim` after the restart take Jarvis over.
 *
 * @param {import('../store/index.js').Store} store
 * @returns {number} entries deleted by the wipe.
 */
export function wipeKeepingRoles(store) {
  return store.transaction(() => {
    const kept = KEPT.map((ns) => [store.scoped(ns), store.scoped(ns).list()]);
    const cleared = store.clearAll();
    for (const [kv, entries] of kept) for (const { key, value } of entries) kv.set(key, value);
    return cleared;
  });
}

/** A Map behind the scoped-store shape, for a dispatcher run without a store (tests). */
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
 *   locked?: boolean,
 *   match?: (a: string, b: string) => boolean,
 *   accountOf?: (id: string) => string,
 *   store?: import('../store/index.js').Store,
 *   now?: () => number,
 * }} [opts]  `owner` and `locked`: from the environment. `match`: whether two ids are one person.
 */
export function createAdmins({ owner: fixed = '', locked = false, match = sameUser, accountOf = () => '', store, now = () => Date.now() } = {}) {
  const kv = store ? store.scoped(ADMINS) : memoryKv();
  const stored = store ? store.scoped(OWNER) : memoryKv();
  if (fixed) stored.set('id', fixed);

  const owner = () => (locked ? '' : stored.get('id') || '');
  const isOwner = (id) => !!id && !!owner() && match(owner(), id);

  /**
   * Whether an admin entry is this person. The first message of an admin ties the entry to their account, and so does a
   * second `admin add` with a number whose account is known.
   */
  function isEntry({ key, value }, id) {
    const account = accountOf(id);
    if (value.account) return value.account === account;
    if (!match(key, id)) return false;
    if (account) kv.set(key, { ...value, account });
    return true;
  }

  /** Whether `id` is an admin; the owner is one. */
  const isAdmin = (id) => !!id && (isOwner(id) || kv.list().some((e) => isEntry(e, id)));

  const isUsed = ({ account, used }) => !!(account || used);

  /** Remember that an admin has written: a role that nobody uses may belong to a mistyped number. */
  function wrote(id) {
    const [entry, ...more] = kv.list().filter((e) => isEntry(e, id));
    for (const { key } of more) kv.delete(key); // the same person, added by number and with a mention
    const value = entry && kv.get(entry.key); // read again: the account may be there since the lines above
    if (value && !isUsed(value)) kv.set(entry.key, { ...value, used: true });
  }

  /**
   * The owner first, then the admins: since when, and whether they ever wrote. An admin is named by the account
   * when it is known, because the number may have changed.
   */
  const list = () => [
    ...(owner() ? [{ id: owner(), owner: true }] : []),
    ...kv.list()
      // The account of a number is known only from a message.
      .map(({ key, value }) => ({ id: value.account || key, owner: false, at: value.at, used: isUsed(value) || !['', key].includes(accountOf(key)) }))
      .filter((a) => !isOwner(a.id)),
  ];

  /**
   * Add an admin. `named` is the id that was given when it is not `id`: a mention names the account, and `id` is then
   * the last known number of it, which can have a new holder by now.
   *
   * @returns {boolean} false when `id` is empty or already an admin.
   */
  function add(id, by, named = id) {
    if (!id || isAdmin(id)) return false;
    const before = kv.get(id); // of an admin who had this number and keeps the role with another one
    if (before) kv.set(before.account, before);
    const account = named !== id && accountOf(named);
    kv.set(id, { by, at: now(), ...(account && account !== id && { account }) }); // an account next to its own id would only say that they have written
    return true;
  }

  /** Remove an admin. @returns {boolean} false when `id` is not one; the owner is not removed. */
  function remove(id) {
    const all = kv.list();
    const theirs = all.filter((e) => isEntry(e, id));
    // Nobody with this number now: then the one who was added with it.
    const hits = theirs.length ? theirs : all.filter((e) => match(e.key, id));
    for (const { key } of hits) kv.delete(key);
    return hits.length > 0;
  }

  const hasOwner = () => locked || !!owner();

  /** Make `id` the owner, only while there is none. @returns {boolean} whether it took. */
  function claim(id) {
    if (!id || hasOwner()) return false;
    stored.set('id', id);
    return true;
  }

  return { hasOwner, isOwner, isAdmin, wrote, list, add, remove, claim };
}
