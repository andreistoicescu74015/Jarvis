import { fold } from '../kb/fold.js';

/**
 * @typedef {import('../kb/types.js').KbNode} KbNode
 * @typedef {import('../kb/types.js').NodeKind} NodeKind
 * @typedef {import('../kb/types.js').Entry} Entry
 * @typedef {import('../kb/types.js').EntryFields} EntryFields
 * @typedef {import('../kb/types.js').Week} Week
 * @typedef {'part_of'|'related'|'held_in'|'for_group'} Relation
 */

/** Entry versions in the shape of types.js, with their times, groups and links as JSON columns. */
const ENTRIES = `
  SELECT e.lineage, e.version, e.key, e.kind, e.place AS "where", e.certainty, e.until, e.points,
    e.text, e.note, e.status, e.change, b.by, b.at,
    (SELECT json_group_array(json_object('type', type, 'date', date, 'weekFrom', week_from,
        'weekTo', week_to, 'weekday', weekday, 'start', start, 'end', end, 'groups', json(groups)) ORDER BY pos)
      FROM kb_entry_time WHERE entry = e.id) AS "when",
    (SELECT json_group_array(name ORDER BY pos) FROM kb_entry_group WHERE entry = e.id) AS groups,
    (SELECT json_group_array(json_object('label', label, 'url', url) ORDER BY pos)
      FROM kb_entry_link WHERE entry = e.id) AS urls
  FROM kb_entry e JOIN kb_batch b ON b.id = e.batch`;

/** Holds for the current version of an entry that is not retired. */
const LIVE = `e.status <> 'retired'
  AND NOT EXISTS (SELECT 1 FROM kb_entry n WHERE n.lineage = e.lineage AND n.version = e.version + 1)`;

/** node:sqlite returns objects without a prototype; callers get ordinary ones. */
const plain = (row) => ({ ...row });

/** Leave out what was not said: in types.js a missing value or an empty list is an absent field. */
const said = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));

const toEntry = (row) =>
  said({
    ...row,
    when: JSON.parse(row.when).map(said),
    groups: JSON.parse(row.groups),
    urls: JSON.parse(row.urls),
  });

/**
 * The key this one extends, or ''. `room` and `group` only sort the keys: as nodes they would put
 * every room two steps away from every other room.
 */
function parentOf(key) {
  const parent = key.split('/').slice(0, -1).join('/');
  return parent === 'room' || parent === 'group' ? '' : parent;
}

/** The kind of a parent nobody described, from its key alone. */
function parentKind(key) {
  const [first, second] = key.split('/');
  if (first === 'room' || first === 'group') return first;
  return second ? 'topic' : 'subject';
}

/**
 * The knowledge base: a graph of keywords, and entries (the announced facts) kept on its nodes. Every
 * change belongs to a batch, which is atomic, audited and can be undone.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ transaction: <T>(fn: () => T) => T, now: () => number }} deps
 */
export function createKb(db, { transaction, now }) {
  const selNode = db.prepare('SELECT key, kind, label FROM kb_node WHERE key = ?');
  const selNodes = db.prepare('SELECT key, kind, label FROM kb_node ORDER BY key');
  const insNode = db.prepare('INSERT INTO kb_node (key, kind, label) VALUES (?, ?, ?)');
  const delNode = db.prepare(`
    DELETE FROM kb_node WHERE key = ?1
      AND NOT EXISTS (SELECT 1 FROM kb_alias WHERE key = ?1)
      AND NOT EXISTS (SELECT 1 FROM kb_edge WHERE src = ?1 OR dst = ?1)
      AND NOT EXISTS (SELECT 1 FROM kb_entry e WHERE e.key = ?1 AND ${LIVE})`);

  const selAlias = db.prepare('SELECT key FROM kb_alias WHERE form = ?');
  const selAliases = db.prepare('SELECT form, key, exact FROM kb_alias ORDER BY form');
  const insAlias = db.prepare('INSERT INTO kb_alias (form, key, exact) VALUES (?, ?, ?)');
  const delAlias = db.prepare('DELETE FROM kb_alias WHERE form = ?');

  const insEdge = db.prepare('INSERT INTO kb_edge (src, rel, dst) VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
  const delEdge = db.prepare('DELETE FROM kb_edge WHERE src = ? AND rel = ? AND dst = ?');
  const walk = db.prepare(`
    WITH RECURSIVE walk (key, distance) AS (
      SELECT key, 0 FROM kb_node WHERE key IN (SELECT value FROM json_each(?1))
      UNION SELECT dst, distance + 1 FROM walk JOIN kb_edge ON src = walk.key WHERE distance < ?2
      UNION SELECT src, distance + 1 FROM walk JOIN kb_edge ON dst = walk.key WHERE distance < ?2
    )
    SELECT key, min(distance) AS distance FROM walk GROUP BY key ORDER BY distance, key`);

  const selWeeks = db.prepare('SELECT n, monday FROM kb_week ORDER BY n');
  const delWeeks = db.prepare('DELETE FROM kb_week');
  const insWeek = db.prepare('INSERT INTO kb_week (n, monday) VALUES (?, ?)');

  const selHead = db.prepare(`${ENTRIES} WHERE e.lineage = ? ORDER BY e.version DESC LIMIT 1`);
  const selHistory = db.prepare(`${ENTRIES} WHERE e.lineage = ? ORDER BY e.version`);
  const selLive = db.prepare(`${ENTRIES} WHERE ${LIVE} ORDER BY e.lineage`);
  const selLiveOn = db.prepare(
    `${ENTRIES} WHERE e.key IN (SELECT value FROM json_each(?)) AND ${LIVE} ORDER BY e.lineage`,
  );
  const selNextLineage = db.prepare('SELECT coalesce(max(lineage), 0) + 1 AS lineage FROM kb_entry');
  const insEntry = db.prepare(`
    INSERT INTO kb_entry (batch, lineage, version, key, kind, place, certainty, until, points, text, note, status, change)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insTime = db.prepare(`
    INSERT INTO kb_entry_time (entry, pos, type, date, week_from, week_to, weekday, start, end, groups)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insGroup = db.prepare('INSERT INTO kb_entry_group (entry, pos, name) VALUES (?, ?, ?)');
  const insLink = db.prepare('INSERT INTO kb_entry_link (entry, pos, label, url) VALUES (?, ?, ?, ?)');

  const selMatches = db.prepare(
    'SELECT rowid AS lineage, rank FROM kb_fts WHERE kb_fts MATCH ? ORDER BY rank LIMIT ?',
  );
  const delMatch = db.prepare('DELETE FROM kb_fts WHERE rowid = ?');
  const insMatch = db.prepare(
    'INSERT INTO kb_fts (rowid, key, label, place, text, note, links) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );

  const insBatch = db.prepare('INSERT INTO kb_batch (by, chat_id, source, at, undoes) VALUES (?, ?, ?, ?, ?)');
  const selUndoable = db.prepare(`
    SELECT id, source FROM kb_batch b
    WHERE undoes IS NULL AND NOT EXISTS (SELECT 1 FROM kb_batch u WHERE u.undoes = b.id)
    ORDER BY id DESC LIMIT 1`);
  const insAudit = db.prepare('INSERT INTO kb_audit (batch, subject, before, after) VALUES (?, ?, ?, ?)');
  const selAudit = db.prepare('SELECT subject, before, after FROM kb_audit WHERE batch = ? ORDER BY id DESC');

  /** @param {string} key @returns {KbNode | undefined} */
  function node(key) {
    const row = selNode.get(key);
    return row && plain(row);
  }

  /** @param {number} lineage @returns {Entry | undefined} */
  function head(lineage) {
    const row = selHead.get(lineage);
    return row && toEntry(row);
  }

  function openBatch({ by, chatId, source, undoes = null }) {
    return Number(insBatch.run(by, chatId, source, now(), undoes).lastInsertRowid);
  }

  function audit(batchId, subject, before, after) {
    insAudit.run(batchId, subject, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
  }

  /** Write the version that follows `current`, or the first one of a new entry on `key`. */
  function writeVersion(batchId, current, key, change, fields, status) {
    const on = node(key);
    if (!on && status !== 'retired') throw new Error(`there is no node ${key}`);
    const lineage = current?.lineage ?? selNextLineage.get().lineage;
    const { lastInsertRowid: id } = insEntry.run(
      batchId,
      lineage,
      (current?.version ?? 0) + 1,
      key,
      fields.kind ?? 'info',
      fields.where ?? null,
      fields.certainty ?? 'confirmed',
      fields.until ?? null,
      fields.points ?? null,
      fields.text ?? null,
      fields.note ?? null,
      status,
      change,
    );
    for (const [pos, s] of (fields.when ?? []).entries()) {
      insTime.run(
        id,
        pos,
        s.type,
        s.date ?? null,
        s.weekFrom ?? null,
        s.weekTo ?? null,
        s.weekday ?? null,
        s.start ?? null,
        s.end ?? null,
        s.groups ? JSON.stringify(s.groups) : null,
      );
    }
    for (const [pos, name] of (fields.groups ?? []).entries()) insGroup.run(id, pos, name);
    for (const [pos, { label, url }] of (fields.urls ?? []).entries()) insLink.run(id, pos, label, url);

    delMatch.run(lineage);
    if (status !== 'retired') {
      const links = (fields.urls ?? []).map((u) => u.label).join(' ');
      insMatch.run(lineage, key, on.label, fields.where ?? null, fields.text ?? null, fields.note ?? null, links);
    }
    const written = head(lineage);
    audit(batchId, 'entry', current, written);
    return written;
  }

  /** The writes of one batch. */
  function writer(batchId) {
    /**
     * Create a node, the parents it lacks and the part_of edge to the key it extends. An existing node
     * keeps its kind and label; a parent created here gets its key as label.
     *
     * @param {KbNode} wanted
     * @returns {KbNode} the node as stored.
     */
    function ensureNode({ key, kind, label }) {
      const existing = node(key);
      if (existing) return existing;
      const parent = parentOf(key);
      if (parent) ensureNode({ key: parent, kind: parentKind(parent), label: parent });
      insNode.run(key, kind, label);
      audit(batchId, 'node', null, { key, kind, label });
      if (parent) addEdge(key, 'part_of', parent);
      return { key, kind, label };
    }

    /**
     * Give a node one more name. The form is folded, unless it only counts as written (`exact`).
     *
     * @param {string} form
     * @param {string} key
     * @param {{ exact?: boolean }} [opts]
     * @returns {boolean} false if the form already names that node.
     */
    function addAlias(form, key, { exact = false } = {}) {
      const stored = exact ? form : fold(form);
      const owner = selAlias.get(stored)?.key;
      if (owner === key) return false;
      if (owner) throw new Error(`"${stored}" already names ${owner}`);
      insAlias.run(stored, key, Number(exact));
      audit(batchId, 'alias', null, { form: stored, key, exact });
      return true;
    }

    /**
     * @param {string} src
     * @param {Relation} rel
     * @param {string} dst
     * @returns {boolean} false if the edge is already there.
     */
    function addEdge(src, rel, dst) {
      if (!insEdge.run(src, rel, dst).changes) return false;
      audit(batchId, 'edge', null, { src, rel, dst });
      return true;
    }

    /**
     * Create an entry on an existing node.
     *
     * @param {string} key
     * @param {EntryFields} fields
     * @returns {Entry}
     */
    function add(key, fields) {
      return writeVersion(batchId, undefined, key, 'add', fields, 'active');
    }

    /**
     * Write the next version of an entry.
     *
     * @param {number} lineage
     * @param {Entry['change']} change
     * @param {EntryFields} fields     The complete new set: a field left out is gone.
     * @param {Entry['status']} status
     * @returns {Entry}
     */
    function revise(lineage, change, fields, status) {
      const current = head(lineage);
      if (!current) throw new Error(`there is no entry #${lineage}`);
      return writeVersion(batchId, current, current.key, change, fields, status);
    }

    return { ensureNode, addAlias, addEdge, add, revise };
  }

  return {
    node,

    /** @returns {KbNode[]} */
    nodes() {
      return selNodes.all().map(plain);
    },

    /** @returns {{ form: string, key: string, exact: boolean }[]} */
    aliases() {
      return selAliases.all().map((row) => ({ ...row, exact: row.exact === 1 }));
    },

    /**
     * The nodes within `depth` edges of `keys`, with the shortest distance. `keys` themselves are in it,
     * at distance 0.
     *
     * @param {string[]} keys
     * @param {number} [depth]
     * @returns {{ key: string, distance: number }[]} nearest first.
     */
    neighbours(keys, depth = 2) {
      return walk.all(JSON.stringify(keys), depth).map(plain);
    },

    /** Replace the teaching calendar. @param {Week[]} weeks */
    setWeeks(weeks) {
      transaction(() => {
        delWeeks.run();
        for (const { n, monday } of weeks) insWeek.run(n, monday);
      });
    },

    /** @returns {Week[]} */
    weeks() {
      return selWeeks.all().map(plain);
    },

    head,

    /**
     * The current version of every entry that is not retired, or only of those on `keys`.
     *
     * @param {{ keys?: string[] }} [opts]
     * @returns {Entry[]}
     */
    heads({ keys } = {}) {
      return (keys ? selLiveOn.all(JSON.stringify(keys)) : selLive.all()).map(toEntry);
    },

    /** Every version of an entry, oldest first. @param {number} lineage @returns {Entry[]} */
    history(lineage) {
      return selHistory.all(lineage).map(toEntry);
    },

    /**
     * Find the entries that hold any word of a text someone typed. A word of three letters or more also
     * finds the words it begins.
     *
     * @param {string} text
     * @param {{ limit?: number }} [opts]
     * @returns {{ lineage: number, rank: number }[]} best first; the lower the rank, the better.
     */
    search(text, { limit = 10 } = {}) {
      // Only quoted letters and digits reach MATCH, so nothing typed is read as FTS5 syntax.
      const words = new Set(fold(text).match(/[\p{L}\p{N}]+/gu));
      if (!words.size) return [];
      const query = [...words].map((w) => (w.length > 2 ? `"${w}"*` : `"${w}"`)).join(' OR ');
      return selMatches.all(query, limit).map(plain);
    },

    /**
     * Run `fn` as one atomic, undoable change. `fn` is synchronous, and the only place that can write.
     *
     * @template T
     * @param {{ by: string, chatId: string, source: string }} meta  `source`: the statements that were confirmed.
     * @param {(tx: ReturnType<typeof writer>) => T} fn
     * @returns {{ id: number, result: T }}
     */
    batch({ by, chatId, source }, fn) {
      return transaction(() => {
        const id = openBatch({ by, chatId, source });
        // Revoked at the end: a tx kept for later would write with no transaction around it.
        const { proxy, revoke } = Proxy.revocable(writer(id), {});
        try {
          return { id, result: fn(proxy) };
        } finally {
          revoke();
        }
      });
    },

    /**
     * Revert the latest batch that is neither an undo nor undone, as a batch of its own. An entry
     * created in it is retired; an entry revised in it gets its previous content back as a new version;
     * the names, edges and nodes it created are removed, except a node still in use.
     *
     * @param {{ by: string, chatId: string }} meta
     * @returns {{ id: number, source: string, lineages: number[] } | undefined} what was reverted.
     */
    undo({ by, chatId }) {
      return transaction(() => {
        const target = selUndoable.get();
        if (!target) return undefined;
        const batchId = openBatch({ by, chatId, source: 'undo', undoes: target.id });
        // Newest first, so that the edges of a node are gone before the node.
        const changes = selAudit
          .all(target.id)
          .map(({ subject, before, after }) => ({ subject, before: JSON.parse(before), after: JSON.parse(after) }));

        // The oldest change of an entry is the last one set here: its `before` is the state to restore.
        const entries = new Map();
        for (const { subject, before, after } of changes) if (subject === 'entry') entries.set(after.lineage, before);
        for (const [lineage, before] of entries) {
          const current = head(lineage);
          writeVersion(batchId, current, current.key, 'undo', before ?? current, before?.status ?? 'retired');
        }

        for (const { subject, after } of changes) {
          let removed = 0;
          if (subject === 'alias') removed = delAlias.run(after.form).changes;
          if (subject === 'edge') removed = delEdge.run(after.src, after.rel, after.dst).changes;
          if (subject === 'node') removed = delNode.run(after.key).changes;
          if (removed) audit(batchId, subject, after, null);
        }
        return { id: target.id, source: target.source, lineages: [...entries.keys()].sort((a, b) => a - b) };
      });
    },
  };
}

/**
 * Empty the knowledge base, audit included. Not a method of it: only the full wipe of the store may
 * take the audit away. Run it in a transaction.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {number} entry versions removed.
 */
export function wipeKb(db) {
  const guard = db.prepare("SELECT sql FROM sqlite_schema WHERE name = 'kb_audit_no_delete'").get().sql;
  db.exec('DROP TRIGGER kb_audit_no_delete; DELETE FROM kb_audit;');
  db.exec(guard);
  db.exec(`
    DELETE FROM kb_fts;
    DELETE FROM kb_entry_time;
    DELETE FROM kb_entry_link;
    DELETE FROM kb_entry_group;
  `);
  const { changes } = db.prepare('DELETE FROM kb_entry').run();
  db.exec(`
    DELETE FROM kb_alias;
    DELETE FROM kb_edge;
    DELETE FROM kb_node;
    DELETE FROM kb_week;
    DELETE FROM kb_batch;
  `);
  return changes;
}
