/**
 * Ordered, idempotent schema migrations, tracked with SQLite's `PRAGMA user_version`.
 * Each entry is one forward step; the runner applies only the steps the database has not seen yet, so
 * calling `migrate` again is a no-op. A step that has run somewhere is never edited: a change is a new step.
 */

/** @type {Array<(db: import('node:sqlite').DatabaseSync) => void>} */
export const MIGRATIONS = [
  // v1 - namespaced key-value store.
  (db) => {
    db.exec(`
      CREATE TABLE kv (
        ns    TEXT NOT NULL,
        key   TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (ns, key)
      );
    `);
  },
  // v2 - knowledge base. A batch is one confirmed set of statements. An entry has one row per version;
  // a change adds a row and never edits one.
  (db) => {
    db.exec(`
      CREATE TABLE kb_batch (
        id      INTEGER PRIMARY KEY,
        by      TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        source  TEXT NOT NULL,
        at      INTEGER NOT NULL,
        undoes  INTEGER UNIQUE REFERENCES kb_batch (id)
      ) STRICT;

      CREATE TABLE kb_node (
        key   TEXT PRIMARY KEY,
        kind  TEXT NOT NULL CHECK (kind IN ('subject', 'activity', 'room', 'group', 'topic')),
        label TEXT NOT NULL
      ) STRICT;

      CREATE TABLE kb_alias (
        form  TEXT PRIMARY KEY CHECK (form <> ''),
        key   TEXT NOT NULL REFERENCES kb_node (key),
        exact INTEGER NOT NULL CHECK (exact IN (0, 1))
      ) STRICT;

      CREATE TABLE kb_edge (
        src TEXT NOT NULL REFERENCES kb_node (key),
        rel TEXT NOT NULL CHECK (rel IN ('part_of', 'related', 'held_in', 'for_group')),
        dst TEXT NOT NULL REFERENCES kb_node (key),
        PRIMARY KEY (src, rel, dst)
      ) STRICT;
      CREATE INDEX kb_edge_dst ON kb_edge (dst);

      CREATE TABLE kb_week (
        n      INTEGER PRIMARY KEY CHECK (n >= 1),
        monday TEXT NOT NULL UNIQUE
      ) STRICT;

      -- key has no foreign key: the rows of a retired entry stay when undo removes its node.
      CREATE TABLE kb_entry (
        id        INTEGER PRIMARY KEY,
        batch     INTEGER NOT NULL REFERENCES kb_batch (id),
        lineage   INTEGER NOT NULL,
        version   INTEGER NOT NULL,
        key       TEXT NOT NULL,
        kind      TEXT NOT NULL CHECK (kind IN ('event', 'deadline', 'rule', 'link', 'info')),
        place     TEXT,
        certainty TEXT NOT NULL CHECK (certainty IN ('confirmed', 'tentative')),
        until     TEXT,
        points    REAL,
        text      TEXT,
        note      TEXT,
        status    TEXT NOT NULL CHECK (status IN ('active', 'cancelled', 'retired')),
        change    TEXT NOT NULL CHECK (change IN ('add', 'update', 'move', 'fix', 'cancel', 'retire', 'undo')),
        UNIQUE (lineage, version)
      ) STRICT;
      CREATE INDEX kb_entry_key ON kb_entry (key);

      CREATE TABLE kb_entry_time (
        entry     INTEGER NOT NULL REFERENCES kb_entry (id),
        pos       INTEGER NOT NULL,
        type      TEXT NOT NULL CHECK (type IN ('at', 'week', 'weekly', 'tbd')),
        date      TEXT,
        week_from INTEGER,
        week_to   INTEGER,
        weekday   INTEGER CHECK (weekday BETWEEN 1 AND 7),
        start     TEXT,
        end       TEXT,
        groups    TEXT, -- JSON array
        PRIMARY KEY (entry, pos)
      ) STRICT;

      CREATE TABLE kb_entry_link (
        entry INTEGER NOT NULL REFERENCES kb_entry (id),
        pos   INTEGER NOT NULL,
        label TEXT NOT NULL,
        url   TEXT NOT NULL,
        PRIMARY KEY (entry, pos)
      ) STRICT;

      CREATE TABLE kb_entry_group (
        entry INTEGER NOT NULL REFERENCES kb_entry (id),
        pos   INTEGER NOT NULL,
        name  TEXT NOT NULL,
        PRIMARY KEY (entry, pos)
      ) STRICT;

      -- before and after are the JSON of the object; NULL means it did not exist.
      CREATE TABLE kb_audit (
        id      INTEGER PRIMARY KEY,
        batch   INTEGER NOT NULL REFERENCES kb_batch (id),
        subject TEXT NOT NULL CHECK (subject IN ('node', 'alias', 'edge', 'entry')),
        before  TEXT,
        after   TEXT
      ) STRICT;
      CREATE INDEX kb_audit_batch ON kb_audit (batch);
      CREATE TRIGGER kb_audit_no_update BEFORE UPDATE ON kb_audit
        BEGIN SELECT RAISE(ABORT, 'the audit is append-only'); END;
      CREATE TRIGGER kb_audit_no_delete BEFORE DELETE ON kb_audit
        BEGIN SELECT RAISE(ABORT, 'the audit is append-only'); END;

      -- One row per current, not retired entry; rowid is the lineage.
      CREATE VIRTUAL TABLE kb_fts USING fts5 (
        key, label, place, text, note, links,
        tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3 4'
      );
    `);
  },
  // v3 - questions are matched against the entries themselves, which knows the endings of words.
  (db) => db.exec('DROP TABLE kb_fts;'),
  // v4 - the breaks between numbered weeks, and the calendar as something a batch changes and undo restores.
  (db) => {
    db.exec(`
      CREATE TABLE kb_break (
        start TEXT PRIMARY KEY,
        end   TEXT NOT NULL CHECK (start <= end)
      ) STRICT;

      ALTER TABLE kb_audit RENAME TO kb_audit_old;
      CREATE TABLE kb_audit (
        id      INTEGER PRIMARY KEY,
        batch   INTEGER NOT NULL REFERENCES kb_batch (id),
        subject TEXT NOT NULL CHECK (subject IN ('node', 'alias', 'edge', 'entry', 'weeks')),
        before  TEXT,
        after   TEXT
      ) STRICT;
      INSERT INTO kb_audit SELECT id, batch, subject, before, after FROM kb_audit_old;
      DROP TABLE kb_audit_old;
      CREATE INDEX kb_audit_batch ON kb_audit (batch);
      CREATE TRIGGER kb_audit_no_update BEFORE UPDATE ON kb_audit
        BEGIN SELECT RAISE(ABORT, 'the audit is append-only'); END;
      CREATE TRIGGER kb_audit_no_delete BEFORE DELETE ON kb_audit
        BEGIN SELECT RAISE(ABORT, 'the audit is append-only'); END;
    `);
  },
  // v5 - a time can last several days.
  (db) => db.exec('ALTER TABLE kb_entry_time ADD COLUMN date_to TEXT;'),
];

/**
 * Apply every pending migration in order. Returns the resulting schema version.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @returns {number}
 */
export function migrate(db) {
  let version = db.prepare('PRAGMA user_version').get().user_version;
  // An older version of the bot on the data of a newer one: it would misread what it does not know.
  if (version > MIGRATIONS.length) throw new Error(`the database is of a newer version of Jarvis (${version}, this one knows ${MIGRATIONS.length})`);
  for (let i = version; i < MIGRATIONS.length; i++) {
    // Each step and its version bump run as one transaction, so a multi-statement migration that
    // fails (or a crash) part-way rolls back cleanly instead of leaving a half-applied schema that
    // would fail every boot. user_version is part of the db header, so it commits with the step.
    db.exec('BEGIN');
    try {
      MIGRATIONS[i](db);
      db.exec(`PRAGMA user_version = ${i + 1}`); // version is a controlled integer
      db.exec('COMMIT');
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK'); // SQLite has already done it when the disk is full
      throw err;
    }
    version = i + 1;
  }
  return version;
}
