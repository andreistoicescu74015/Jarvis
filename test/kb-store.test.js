import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createStore } from '../src/store/index.js';
import { MIGRATIONS } from '../src/store/migrations.js';

const BY = 'admin-a';
const META = { by: BY, chatId: 'chat-1', source: 'add atlas/review' };
const REVIEW = { key: 'atlas/review', kind: 'activity', label: 'Atlas: review' };

/** Run fn with a store kept in a file and a second connection to it, for what the store does not expose. */
function withFile(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-kb-'));
  const path = join(dir, 'j.db');
  const store = createStore({ path });
  const raw = new DatabaseSync(path);
  try {
    fn(store, raw);
  } finally {
    raw.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The audit rows of a batch, oldest first. */
const auditOf = (raw, batch) =>
  raw
    .prepare('SELECT subject, before, after FROM kb_audit WHERE batch = ? ORDER BY id')
    .all(batch)
    .map((r) => [r.subject, JSON.parse(r.before), JSON.parse(r.after)]);

/** A store whose first batch put entry #1 on atlas/review. */
function withEntry(fields = { kind: 'event', text: 'versiunea 1' }) {
  const store = createStore();
  store.kb.batch(META, (tx) => {
    tx.ensureNode(REVIEW);
    tx.add('atlas/review', fields);
  });
  return store;
}

const revise = (kb, lineage, change, fields, status = 'active') =>
  kb.batch({ ...META, source: `${change} #${lineage}` }, (tx) => tx.revise(lineage, change, fields, status));


test('kb migration: a v1 database keeps its kv rows and gets the knowledge base', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jarvis-kb-'));
  try {
    const path = join(dir, 'j.db');
    const v1 = new DatabaseSync(path);
    MIGRATIONS[0](v1);
    v1.exec(`PRAGMA user_version = 1;
      INSERT INTO kv VALUES ('admins', 'a1', '{"by":"seed"}'), ('notes', 'n1', '"text"');`);
    v1.close();

    const store = createStore({ path });
    assert.deepEqual(store.kv.list('admins'), [{ key: 'a1', value: { by: 'seed' } }]);
    assert.equal(store.kv.get('notes', 'n1'), 'text');
    store.kb.batch(META, (tx) => tx.ensureNode(REVIEW));
    store.close();

    const reopened = createStore({ path });
    assert.deepEqual(reopened.kb.node('atlas/review'), REVIEW);
    assert.equal(reopened.kv.get('notes', 'n1'), 'text');
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kb ensureNode: creates the missing parents and the part_of edges', () => {
  const { kb } = createStore();
  const { result } = kb.batch(META, (tx) => tx.ensureNode({ key: 'atlas/lab/invoice-2', kind: 'activity', label: 'Invoice 2' }));
  assert.deepEqual(result, { key: 'atlas/lab/invoice-2', kind: 'activity', label: 'Invoice 2' });
  assert.deepEqual(kb.nodes(), [
    { key: 'atlas', kind: 'subject', label: 'atlas' },
    { key: 'atlas/lab', kind: 'topic', label: 'atlas/lab' },
    { key: 'atlas/lab/invoice-2', kind: 'activity', label: 'Invoice 2' },
  ]);
  assert.deepEqual(kb.neighbours(['atlas']), [
    { key: 'atlas', distance: 0 },
    { key: 'atlas/lab', distance: 1 },
    { key: 'atlas/lab/invoice-2', distance: 2 },
  ]);
  assert.equal(kb.node('orion'), undefined);
});

test('kb ensureNode: an existing node keeps its kind and label', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => tx.ensureNode({ key: 'atlas', kind: 'subject', label: 'New office' }));
  const { result } = kb.batch(META, (tx) => tx.ensureNode({ key: 'atlas', kind: 'topic', label: 'Altceva' }));
  assert.deepEqual(result, { key: 'atlas', kind: 'subject', label: 'New office' });
  assert.deepEqual(kb.nodes(), [result]);
});

test('kb addAlias: folds the form unless it is exact, and refuses a form that names another node', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'atlas', kind: 'subject', label: 'New office' });
    tx.ensureNode({ key: 'la', kind: 'subject', label: 'Los Angeles' });
    assert.equal(tx.addAlias('New  Office', 'atlas'), true);
    assert.equal(tx.addAlias('new office', 'atlas'), false);
    assert.equal(tx.addAlias('LA', 'la', { exact: true }), true);
    assert.throws(() => tx.addAlias('NEW OFFICE', 'la'), /"new office" already names atlas/);
    assert.throws(() => tx.addAlias('orion', 'orion'), /FOREIGN KEY/);
  });
  assert.deepEqual(kb.aliases(), [
    { form: 'LA', key: 'la', exact: true },
    { form: 'new office', key: 'atlas', exact: false },
  ]);
});

test('kb neighbours: walks edges both ways, gives the shortest distance and survives a cycle', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    for (const key of ['a', 'b', 'c', 'd', 'e']) tx.ensureNode({ key, kind: 'topic', label: key });
    assert.equal(tx.addEdge('a', 'related', 'b'), true);
    assert.equal(tx.addEdge('a', 'related', 'b'), false);
    tx.addEdge('b', 'related', 'c');
    tx.addEdge('c', 'related', 'a');
    tx.addEdge('d', 'held_in', 'c');
    tx.addEdge('d', 'for_group', 'e');
    assert.throws(() => tx.addEdge('a', 'knows', 'b'), /CHECK/);
  });
  const near = (...args) => kb.neighbours(...args).map((n) => `${n.key}${n.distance}`).join(' ');
  assert.equal(near(['a']), 'a0 b1 c1 d2');
  assert.equal(near(['a'], 1), 'a0 b1 c1');
  assert.equal(near(['a'], 9), 'a0 b1 c1 d2 e3');
  assert.equal(near(['a', 'd'], 1), 'a0 d0 b1 c1 e1');
  assert.equal(near(['nimic']), '');
});

test('kb calendar: replaced as a whole or not at all, and undone like any other change', () => {
  const { kb } = createStore();
  const set = (next) => kb.batch(META, (tx) => tx.setCalendar(next));
  const first = { weeks: [{ n: 1, monday: '2030-09-30' }, { n: 2, monday: '2030-10-07' }], breaks: [{ from: '2030-12-23', to: '2031-01-05' }] };
  const second = { weeks: [{ n: 1, monday: '2031-09-29' }], breaks: [] };
  assert.deepEqual(kb.calendar(), { weeks: [], breaks: [] });
  set(first);
  set(second);
  assert.deepEqual(kb.calendar(), second);
  assert.throws(() => set({ weeks: [{ n: 1, monday: '2032-10-04' }, { n: 1, monday: '2032-10-11' }], breaks: [] }), /UNIQUE/);
  assert.deepEqual(kb.calendar(), second);
  kb.undo(META);
  assert.deepEqual(kb.calendar(), first);
  kb.undo(META);
  assert.deepEqual(kb.calendar(), { weeks: [], breaks: [] });
});

test('kb entries: every field comes back as it was given, in order', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_900_000_000_000 });
  const { kb } = createStore();
  const fields = {
    kind: 'event',
    when: [
      { type: 'weekly', weekday: 5, start: '16:00', end: '18:00', groups: ['902', '901/2'] },
      { type: 'at', date: '2030-11-15', start: '14:00' },
      { type: 'at', date: '2030-11-18', dateTo: '2030-11-20' },
      { type: 'week', weekFrom: 13, weekTo: 14 },
      { type: 'tbd' },
    ],
    where: 'X101',
    groups: ['902', '901/2'],
    certainty: 'tentative',
    until: '2030-11-16',
    points: 2.5,
    text: 'Review cu 5 subiecte',
    note: 'fara "telefoane"',
    urls: [{ label: 'Subiecte', url: 'https://example.org/b' }, { label: 'Barem', url: 'https://example.org/a' }],
  };
  const { id, result } = kb.batch(META, (tx) => {
    tx.ensureNode(REVIEW);
    return tx.add('atlas/review', fields);
  });
  assert.equal(id, 1);
  assert.deepEqual(result, {
    ...fields,
    lineage: 1,
    version: 1,
    key: 'atlas/review',
    status: 'active',
    change: 'add',
    by: BY,
    at: 1_900_000_000_000,
  });
  assert.deepEqual(kb.head(1), result);
});

test('kb entries: what was not said is absent, kind and certainty have defaults', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_900_000_000_000 });
  const { kb } = withEntry({ when: [], groups: [], urls: [] });
  assert.deepEqual(kb.head(1), {
    lineage: 1,
    version: 1,
    key: 'atlas/review',
    kind: 'info',
    certainty: 'confirmed',
    status: 'active',
    change: 'add',
    by: BY,
    at: 1_900_000_000_000,
  });
  assert.equal(kb.head(2), undefined);
  assert.deepEqual(kb.history(2), []);
});

test('kb entries: revise writes the next version with exactly the given fields', () => {
  const { kb } = withEntry({ kind: 'event', where: 'X101', text: 'versiunea 1' });
  const { result } = revise(kb, 1, 'move', { kind: 'event', where: 'X102' });
  assert.equal(result.version, 2);
  assert.equal(result.where, 'X102');
  assert.equal('text' in result, false);
  revise(kb, 1, 'cancel', { kind: 'event', where: 'X102' }, 'cancelled');
  assert.deepEqual(
    kb.history(1).map((e) => [e.version, e.change, e.status, e.where]),
    [
      [1, 'add', 'active', 'X101'],
      [2, 'move', 'active', 'X102'],
      [3, 'cancel', 'cancelled', 'X102'],
    ],
  );
  assert.deepEqual(kb.head(1), kb.history(1)[2]);
});

test('kb entries: an unknown lineage, node or closed-set value is refused', () => {
  const { kb } = withEntry();
  assert.throws(() => revise(kb, 7, 'update', {}), /there is no entry #7/);
  assert.throws(() => kb.batch(META, (tx) => tx.add('orion/report-2', {})), /there is no node orion\/report-2/);
  assert.throws(() => revise(kb, 1, 'update', { kind: 'zvon' }), /CHECK/);
  assert.throws(() => revise(kb, 1, 'update', {}, 'lost'), /CHECK/);
  assert.equal(kb.history(1).length, 1);
});

test('kb heads: the current versions that are not retired, all or on some keys', () => {
  const { kb } = withEntry();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'orion/report-2', kind: 'activity', label: 'Orion: report 2' });
    tx.add('orion/report-2', { text: 'doi' });
    tx.add('orion/report-2', { text: 'trei' });
    tx.add('orion', { text: 'patru' });
  });
  revise(kb, 2, 'retire', { text: 'doi' }, 'retired');
  revise(kb, 3, 'cancel', { text: 'trei' }, 'cancelled');
  const seen = (opts) => kb.heads(opts).map((e) => `${e.lineage}v${e.version}`).join(' ');
  assert.equal(seen(), '1v1 3v2 4v1');
  assert.equal(seen({ keys: ['orion/report-2', 'atlas/review'] }), '1v1 3v2');
  assert.equal(seen({ keys: [] }), '');
  assert.equal(kb.head(2).status, 'retired');
});

test('kb batch: a throw half way leaves nothing behind', () =>
  withFile((store, raw) => {
    const { kb } = store;
    assert.throws(
      () =>
        kb.batch(META, (tx) => {
          tx.ensureNode(REVIEW);
          tx.addAlias('review', 'atlas/review');
          tx.add('atlas/review', { text: 'disparut', when: [{ type: 'tbd' }], groups: ['101'] });
          throw new Error('boom');
        }),
      /boom/,
    );
    assert.deepEqual([kb.nodes(), kb.aliases(), kb.heads()], [[], [], []]);
    for (const table of ['kb_batch', 'kb_audit', 'kb_edge', 'kb_entry_time', 'kb_entry_group'])
      assert.equal(raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table);
    const { result } = kb.batch(META, (tx) => {
      tx.ensureNode(REVIEW);
      return tx.add('atlas/review', {});
    });
    assert.equal(result.lineage, 1);
  }));

test('kb batch: nothing else writes, and a tx kept past its batch is dead', () => {
  const { kb } = createStore();
  for (const write of ['ensureNode', 'addAlias', 'addEdge', 'add', 'revise']) assert.equal(write in kb, false, write);
  let kept;
  kb.batch(META, (tx) => (kept = tx));
  assert.throws(() => kept.ensureNode(REVIEW), TypeError);
  assert.deepEqual(kb.nodes(), []);
});

test('kb audit: each write leaves what was there before and after, and the rows cannot change', () =>
  withFile(({ kb }, raw) => {
    const first = kb.batch(META, (tx) => {
      tx.ensureNode(REVIEW);
      tx.addAlias('Reviewul', 'atlas/review');
      tx.addAlias('reviewul', 'atlas/review'); // changes nothing, so it leaves no row
      return tx.add('atlas/review', { text: 'unu' });
    });
    assert.deepEqual(auditOf(raw, first.id), [
      ['node', null, { key: 'atlas', kind: 'subject', label: 'atlas' }],
      ['node', null, REVIEW],
      ['edge', null, { src: 'atlas/review', rel: 'part_of', dst: 'atlas' }],
      ['alias', null, { form: 'reviewul', key: 'atlas/review', exact: false }],
      ['entry', null, first.result],
    ]);
    const second = revise(kb, 1, 'update', { text: 'doi' });
    assert.deepEqual(auditOf(raw, second.id), [['entry', first.result, second.result]]);
    const batch = raw.prepare('SELECT by, chat_id, source FROM kb_batch WHERE id = ?').get(second.id);
    assert.deepEqual({ ...batch }, { by: BY, chat_id: 'chat-1', source: 'update #1' });

    kb.undo({ by: 'admin-b', chatId: 'chat-2' });
    assert.deepEqual(auditOf(raw, 3), [['entry', second.result, kb.head(1)]]);
    assert.equal(kb.head(1).by, 'admin-b');

    assert.throws(() => raw.exec("UPDATE kb_audit SET after = ''"), /append-only/);
    assert.throws(() => raw.exec('DELETE FROM kb_audit'), /append-only/);
  }));

test('kb batchesSince, headsAt and lastSaves: what each batch changed, what there was right after it, and who saved when', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { kb } = withEntry({ text: 'one' });
  t.mock.timers.setTime(2000);
  revise(kb, 1, 'update', { text: 'two' });
  t.mock.timers.setTime(3000);
  kb.undo({ by: 'admin-b', chatId: 'chat-2' });
  assert.deepEqual(kb.batchesSince(0).at(-1).changes.map((c) => c.subject), ['node', 'node', 'edge', 'entry']);
  const [third, second, ...older] = kb.batchesSince(2000);
  assert.deepEqual([second.id, second.by, second.at, second.undoes], [2, BY, 2000, null]);
  assert.deepEqual([third.id, third.by, third.at, third.undoes], [3, 'admin-b', 3000, 2]);
  assert.deepEqual(older, []);
  assert.deepEqual(second.changes.map((c) => [c.before.text, c.after.text]), [['one', 'two']]);
  assert.deepEqual(kb.lastSaves(), [{ by: BY, at: 2000 }, { by: 'admin-b', at: 3000 }]);
  revise(kb, 1, 'retire', { text: 'one' }, 'retired');
  assert.deepEqual([1, 2, 3, 4].map((id) => kb.headsAt(id).map((e) => e.text)), [['one'], ['two'], ['one'], []]);
});

test('kb undo: a created entry is retired, and the names, edges and nodes of the batch go', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => tx.ensureNode({ key: 'atlas', kind: 'subject', label: 'New office' }));
  const { id } = kb.batch(META, (tx) => {
    tx.ensureNode(REVIEW);
    tx.ensureNode({ key: 'room/x101', kind: 'room', label: 'X101' });
    tx.addAlias('review', 'atlas/review');
    tx.addAlias('office', 'atlas');
    tx.addEdge('atlas/review', 'held_in', 'room/x101');
    tx.add('atlas/review', { text: 'unu' });
    tx.add('atlas', { text: 'doi' });
  });
  const [{ at }] = kb.batchesSince(0);
  assert.deepEqual(kb.undo(META), { id, by: META.by, at, source: META.source, lineages: [1, 2] });
  assert.deepEqual(kb.nodes().map((n) => n.key), ['atlas']);
  assert.deepEqual(kb.aliases(), []);
  assert.deepEqual(kb.neighbours(['atlas']), [{ key: 'atlas', distance: 0 }]);
  assert.deepEqual(kb.heads(), []);
  assert.deepEqual(
    kb.history(1).map((e) => [e.change, e.status, e.text]),
    [['add', 'active', 'unu'], ['undo', 'retired', 'unu']],
  );
  // The number of a retired entry is not given again, and the entry cannot return without its node.
  assert.throws(() => revise(kb, 1, 'update', { text: 'unu' }), /there is no node atlas\/review/);
  assert.equal(kb.batch(META, (tx) => tx.add('atlas', {})).result.lineage, 3);
});

test('kb undo: a revised entry gets back the content and status it had before the batch', () => {
  const fields = { kind: 'event', when: [{ type: 'at', date: '2030-11-15' }], groups: ['101'], text: 'unu' };
  const { kb } = withEntry(fields);
  revise(kb, 1, 'cancel', fields, 'cancelled');
  kb.batch(META, (tx) => {
    tx.revise(1, 'update', { text: 'doi' }, 'active');
    tx.revise(1, 'update', { text: 'trei' }, 'active');
  });
  assert.deepEqual(kb.undo(META).lineages, [1]);
  const { version, change, at, ...restored } = kb.head(1);
  const { version: v2, change: c2, at: at2, ...before } = kb.history(1)[1];
  assert.deepEqual([version, change, v2, c2], [5, 'undo', 2, 'cancel']);
  assert.deepEqual(restored, before);
});

test('kb undo: twice in a row goes one batch further back each time, then there is nothing left', () => {
  const { kb } = withEntry();
  revise(kb, 1, 'update', { text: 'versiunea 2' });
  revise(kb, 1, 'update', { text: 'versiunea 3' });
  const step = () => [kb.undo(META)?.id, kb.head(1).status, kb.head(1).text];
  assert.deepEqual(step(), [3, 'active', 'versiunea 2']);
  assert.deepEqual(step(), [2, 'active', 'versiunea 1']); // not version 3, which the first undo wrote over
  assert.deepEqual(step(), [1, 'retired', 'versiunea 1']);
  assert.equal(kb.undo(META), undefined);
  assert.equal(kb.history(1).length, 6);
  assert.deepEqual(kb.nodes(), []);
});

test('kb undo: a batch made after an undo is undone back to the state that undo left', () => {
  const { kb } = withEntry();
  revise(kb, 1, 'update', { text: 'versiunea 2' });
  kb.undo(META); // back to 1
  const { id } = revise(kb, 1, 'update', { text: 'versiunea 4' });
  assert.equal(kb.undo(META).id, id);
  assert.equal(kb.head(1).text, 'versiunea 1');
  assert.equal(kb.undo(META).id, 1); // batch 2 is already undone, so next is the one that created #1
  assert.equal(kb.head(1).status, 'retired');
});

test('kb undo: a node still in use outside the batch stays', () =>
  withFile(({ kb }, raw) => {
    kb.batch(META, (tx) => {
      for (const key of ['a', 'b', 'c']) tx.ensureNode({ key, kind: 'topic', label: key });
    });
    // Undoing the latest batch first leaves no such node behind, so the uses are written by hand.
    raw.exec(`
      INSERT INTO kb_batch (id, by, chat_id, source, at, undoes) VALUES (90, 'x', 'x', 'undo', 0, 90);
      INSERT INTO kb_alias VALUES ('forma', 'a', 0);
      INSERT INTO kb_entry (batch, lineage, version, key, kind, certainty, status, change)
        VALUES (90, 1, 1, 'b', 'info', 'confirmed', 'active', 'add');`);
    kb.undo(META);
    assert.deepEqual(kb.nodes().map((n) => n.key), ['a', 'b']);
  }));

test('store: clearAll empties the knowledge base and its audit', () =>
  withFile((store, raw) => {
    const { kb } = store;
    const fill = () =>
      kb.batch(META, (tx) => {
        tx.ensureNode(REVIEW);
        tx.addAlias('review', 'atlas/review');
        return tx.add('atlas/review', {
          text: 'unu',
          when: [{ type: 'tbd' }],
          groups: ['101'],
          urls: [{ label: 'Formular', url: 'https://example.org/f' }],
        });
      }).result;
    fill();
    kb.undo(META);
    fill();
    kb.batch(META, (tx) => tx.setCalendar({ weeks: [{ n: 1, monday: '2030-09-30' }], breaks: [{ from: '2030-12-23', to: '2031-01-05' }] }));
    store.kv.set('ns', 'k', 1);

    assert.equal(store.clearAll(), 4); // one kv row and three entry versions
    const tables = raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'kb!_%' ESCAPE '!'").all();
    for (const { name } of tables)
      assert.equal(raw.prepare(`SELECT count(*) AS n FROM ${name}`).get().n, 0, name);

    assert.equal(fill().lineage, 1);
    assert.throws(() => raw.exec('DELETE FROM kb_audit'), /append-only/); // the guard is back
  }));
