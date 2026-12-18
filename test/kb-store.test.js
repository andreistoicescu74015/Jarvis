import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createStore } from '../src/store/index.js';
import { MIGRATIONS } from '../src/store/migrations.js';

const BY = 'admin-a';
const META = { by: BY, chatId: 'chat-1', source: 'add mn/colocviu' };
const COLOCVIU = { key: 'mn/colocviu', kind: 'assessment', label: 'Colocviu MN' };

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

/** A store whose first batch put entry #1 on mn/colocviu. */
function withEntry(fields = { kind: 'event', text: 'versiunea 1' }) {
  const store = createStore();
  store.kb.batch(META, (tx) => {
    tx.ensureNode(COLOCVIU);
    tx.add('mn/colocviu', fields);
  });
  return store;
}

const revise = (kb, lineage, change, fields, status = 'active') =>
  kb.batch({ ...META, source: `${change} #${lineage}` }, (tx) => tx.revise(lineage, change, fields, status));

const lineagesFor = (kb, text) => kb.search(text).map((m) => m.lineage).sort();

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
    store.kb.batch(META, (tx) => tx.ensureNode(COLOCVIU));
    store.close();

    const reopened = createStore({ path });
    assert.deepEqual(reopened.kb.node('mn/colocviu'), COLOCVIU);
    assert.equal(reopened.kv.get('notes', 'n1'), 'text');
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kb ensureNode: creates the missing parents and the part_of edges', () => {
  const { kb } = createStore();
  const { result } = kb.batch(META, (tx) => tx.ensureNode({ key: 'mn/lab/tema-2', kind: 'assessment', label: 'Tema 2' }));
  assert.deepEqual(result, { key: 'mn/lab/tema-2', kind: 'assessment', label: 'Tema 2' });
  assert.deepEqual(kb.nodes(), [
    { key: 'mn', kind: 'subject', label: 'mn' },
    { key: 'mn/lab', kind: 'topic', label: 'mn/lab' },
    { key: 'mn/lab/tema-2', kind: 'assessment', label: 'Tema 2' },
  ]);
  assert.deepEqual(kb.neighbours(['mn']), [
    { key: 'mn', distance: 0 },
    { key: 'mn/lab', distance: 1 },
    { key: 'mn/lab/tema-2', distance: 2 },
  ]);
  assert.equal(kb.node('tais'), undefined);
});

test('kb ensureNode: an existing node keeps its kind and label', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => tx.ensureNode({ key: 'mn', kind: 'subject', label: 'Metode numerice' }));
  const { result } = kb.batch(META, (tx) => tx.ensureNode({ key: 'mn', kind: 'topic', label: 'Altceva' }));
  assert.deepEqual(result, { key: 'mn', kind: 'subject', label: 'Metode numerice' });
  assert.deepEqual(kb.nodes(), [result]);
});

test('kb ensureNode: rooms and groups are not tied together through their prefix', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'room/x101', kind: 'room', label: 'X101' });
    tx.ensureNode({ key: 'room/x102', kind: 'room', label: 'X102' });
    tx.ensureNode({ key: 'group/901/2', kind: 'group', label: '901, semigrupa 2' });
  });
  assert.deepEqual(kb.nodes().map((n) => n.key), ['group/901', 'group/901/2', 'room/x101', 'room/x102']);
  assert.equal(kb.node('group/901').kind, 'group');
  assert.deepEqual(kb.neighbours(['room/x101']), [{ key: 'room/x101', distance: 0 }]);
});

test('kb addAlias: folds the form unless it is exact, and refuses a form that names another node', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'mn', kind: 'subject', label: 'Metode numerice' });
    tx.ensureNode({ key: 'cel', kind: 'subject', label: 'Circuite' });
    assert.equal(tx.addAlias('Metode  Numerice', 'mn'), true);
    assert.equal(tx.addAlias('metode numerice', 'mn'), false);
    assert.equal(tx.addAlias('CEL', 'cel', { exact: true }), true);
    assert.throws(() => tx.addAlias('METODE NUMERICE', 'cel'), /"metode numerice" already names mn/);
    assert.throws(() => tx.addAlias('tais', 'tais'), /FOREIGN KEY/);
  });
  assert.deepEqual(kb.aliases(), [
    { form: 'CEL', key: 'cel', exact: true },
    { form: 'metode numerice', key: 'mn', exact: false },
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

test('kb weeks: setWeeks replaces the calendar, all of it or nothing', () => {
  const { kb } = createStore();
  assert.deepEqual(kb.weeks(), []);
  kb.setWeeks([{ n: 1, monday: '2030-09-30' }, { n: 2, monday: '2030-10-07' }]);
  const second = [{ n: 1, monday: '2031-09-29' }];
  kb.setWeeks(second);
  assert.deepEqual(kb.weeks(), second);
  assert.throws(() => kb.setWeeks([{ n: 1, monday: '2032-10-04' }, { n: 1, monday: '2032-10-11' }]), /UNIQUE/);
  assert.deepEqual(kb.weeks(), second);
});

test('kb entries: every field comes back as it was given, in order', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_900_000_000_000 });
  const { kb } = createStore();
  const fields = {
    kind: 'event',
    when: [
      { type: 'weekly', weekday: 5, start: '16:00', end: '18:00', groups: ['902', '901/2'] },
      { type: 'at', date: '2030-11-15', start: '14:00' },
      { type: 'week', weekFrom: 13, weekTo: 14 },
      { type: 'tbd' },
    ],
    where: 'X101',
    groups: ['902', '901/2'],
    certainty: 'tentative',
    until: '2030-11-16',
    points: 2.5,
    text: 'Colocviu cu 5 subiecte',
    note: 'fara "telefoane"',
    urls: [{ label: 'Subiecte', url: 'https://example.org/b' }, { label: 'Barem', url: 'https://example.org/a' }],
  };
  const { id, result } = kb.batch(META, (tx) => {
    tx.ensureNode(COLOCVIU);
    return tx.add('mn/colocviu', fields);
  });
  assert.equal(id, 1);
  assert.deepEqual(result, {
    ...fields,
    lineage: 1,
    version: 1,
    key: 'mn/colocviu',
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
    key: 'mn/colocviu',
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
  assert.throws(() => kb.batch(META, (tx) => tx.add('tais/test-2', {})), /there is no node tais\/test-2/);
  assert.throws(() => revise(kb, 1, 'update', { kind: 'zvon' }), /CHECK/);
  assert.throws(() => revise(kb, 1, 'update', {}, 'lost'), /CHECK/);
  assert.equal(kb.history(1).length, 1);
});

test('kb heads: the current versions that are not retired, all or on some keys', () => {
  const { kb } = withEntry();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'tais/test-2', kind: 'assessment', label: 'Test 2 TAIS' });
    tx.add('tais/test-2', { text: 'doi' });
    tx.add('tais/test-2', { text: 'trei' });
    tx.add('tais', { text: 'patru' });
  });
  revise(kb, 2, 'retire', { text: 'doi' }, 'retired');
  revise(kb, 3, 'cancel', { text: 'trei' }, 'cancelled');
  const seen = (opts) => kb.heads(opts).map((e) => `${e.lineage}v${e.version}`).join(' ');
  assert.equal(seen(), '1v1 3v2 4v1');
  assert.equal(seen({ keys: ['tais/test-2', 'mn/colocviu'] }), '1v1 3v2');
  assert.equal(seen({ keys: [] }), '');
  assert.equal(kb.head(2).status, 'retired');
});

test('kb search: finds a word with or without diacritics, on either side', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'mn', kind: 'subject', label: 'Metode numerice' });
    tx.add('mn', { text: 'Ședință de pregătire', where: 'la curs' });
    tx.add('mn', { text: 'Sedinta de pregatire', note: 'aduceți foi' });
    tx.add('mn', { text: 'Ţinută lejeră', urls: [{ label: 'Formular', url: 'https://example.org/f' }] });
  });
  assert.deepEqual(lineagesFor(kb, 'ședință'), [1, 2]);
  assert.deepEqual(lineagesFor(kb, 'SEDINTA'), [1, 2]);
  assert.deepEqual(lineagesFor(kb, 'şedinţă'), [1, 2]); // cedilla forms
  assert.deepEqual(lineagesFor(kb, 'ținută'), [3]);
  assert.deepEqual(lineagesFor(kb, 'curs sau formular'), [1, 3]); // place, link label; any word counts
  assert.deepEqual(lineagesFor(kb, 'aduceti'), [2]); // note
  assert.deepEqual(lineagesFor(kb, 'numerice'), [1, 2, 3]); // label of the node
  assert.deepEqual(lineagesFor(kb, 'mn'), [1, 2, 3]); // its key
});

test('kb search: words of three letters or more are prefixes, best match first, limited', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => {
    tx.ensureNode({ key: 'tais', kind: 'subject', label: 'TAIS' });
    tx.add('tais', { text: 'restanta si alte lucruri spuse la seminar despre prezenta' });
    tx.add('tais', { text: 'restanta la laborator' });
    tx.add('tais', { text: 'recuperare' });
  });
  assert.deepEqual(lineagesFor(kb, 'res'), [1, 2]);
  assert.deepEqual(lineagesFor(kb, 're'), []);
  const ranked = kb.search('restanta laborator');
  assert.deepEqual(ranked.map((m) => m.lineage), [2, 1]);
  assert.ok(ranked[0].rank < ranked[1].rank);
  assert.equal(kb.search('restanta laborator', { limit: 1 }).length, 1);
});

test('kb search: typed FTS5 syntax is text, never an error', () => {
  const { kb } = withEntry({ text: 'sala X101' });
  for (const hostile of [
    '"sala',
    '"sala" NEAR("x101" 3',
    'sala* AND (((',
    '(sala OR) NOT',
    '^sala',
    'text: sala',
    '{text note} : sala',
    '-sala + x101',
    "sala'; DROP TABLE kb_entry; --",
    'sala\u0000',
    'sala \u{1E900} \u{1F600}', // a letter newer than the tokenizer, an emoji
  ]) {
    assert.deepEqual(lineagesFor(kb, hostile), [1], hostile);
  }
  for (const empty of ['', '   ', '?!... "" * ( ) :', undefined]) assert.deepEqual(kb.search(empty), []);
  const long = Array.from({ length: 20_000 }, (_, i) => `w${i}`).join(' ');
  assert.deepEqual(lineagesFor(kb, `${long} sala`), [1]);
});

test('kb search: follows the current version and forgets a retired entry', () => {
  const { kb } = withEntry({ text: 'amfiteatru' });
  revise(kb, 1, 'update', { text: 'laborator' });
  assert.deepEqual(lineagesFor(kb, 'amfiteatru'), []);
  assert.deepEqual(lineagesFor(kb, 'laborator'), [1]);
  revise(kb, 1, 'retire', { text: 'laborator' }, 'retired');
  assert.deepEqual(lineagesFor(kb, 'laborator'), []);
  kb.undo(META);
  assert.deepEqual(lineagesFor(kb, 'laborator'), [1]);
});

test('kb batch: a throw half way leaves nothing behind', () =>
  withFile((store, raw) => {
    const { kb } = store;
    assert.throws(
      () =>
        kb.batch(META, (tx) => {
          tx.ensureNode(COLOCVIU);
          tx.addAlias('colocviu', 'mn/colocviu');
          tx.add('mn/colocviu', { text: 'disparut', when: [{ type: 'tbd' }], groups: ['901'] });
          throw new Error('boom');
        }),
      /boom/,
    );
    assert.deepEqual([kb.nodes(), kb.aliases(), kb.heads(), kb.search('disparut')], [[], [], [], []]);
    for (const table of ['kb_batch', 'kb_audit', 'kb_edge', 'kb_entry_time', 'kb_entry_group'])
      assert.equal(raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table);
    const { result } = kb.batch(META, (tx) => {
      tx.ensureNode(COLOCVIU);
      return tx.add('mn/colocviu', {});
    });
    assert.equal(result.lineage, 1);
  }));

test('kb batch: nothing else writes, and a tx kept past its batch is dead', () => {
  const { kb } = createStore();
  for (const write of ['ensureNode', 'addAlias', 'addEdge', 'add', 'revise']) assert.equal(write in kb, false, write);
  let kept;
  kb.batch(META, (tx) => (kept = tx));
  assert.throws(() => kept.ensureNode(COLOCVIU), TypeError);
  assert.deepEqual(kb.nodes(), []);
});

test('kb audit: each write leaves what was there before and after, and the rows cannot change', () =>
  withFile(({ kb }, raw) => {
    const first = kb.batch(META, (tx) => {
      tx.ensureNode(COLOCVIU);
      tx.addAlias('Colocviul', 'mn/colocviu');
      tx.addAlias('colocviul', 'mn/colocviu'); // changes nothing, so it leaves no row
      return tx.add('mn/colocviu', { text: 'unu' });
    });
    assert.deepEqual(auditOf(raw, first.id), [
      ['node', null, { key: 'mn', kind: 'subject', label: 'mn' }],
      ['node', null, COLOCVIU],
      ['edge', null, { src: 'mn/colocviu', rel: 'part_of', dst: 'mn' }],
      ['alias', null, { form: 'colocviul', key: 'mn/colocviu', exact: false }],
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

test('kb undo: a created entry is retired, and the names, edges and nodes of the batch go', () => {
  const { kb } = createStore();
  kb.batch(META, (tx) => tx.ensureNode({ key: 'mn', kind: 'subject', label: 'Metode numerice' }));
  const { id } = kb.batch(META, (tx) => {
    tx.ensureNode(COLOCVIU);
    tx.ensureNode({ key: 'room/x101', kind: 'room', label: 'X101' });
    tx.addAlias('colocviu', 'mn/colocviu');
    tx.addAlias('metode', 'mn');
    tx.addEdge('mn/colocviu', 'held_in', 'room/x101');
    tx.add('mn/colocviu', { text: 'unu' });
    tx.add('mn', { text: 'doi' });
  });
  assert.deepEqual(kb.undo(META), { id, source: META.source, lineages: [1, 2] });
  assert.deepEqual(kb.nodes().map((n) => n.key), ['mn']);
  assert.deepEqual(kb.aliases(), []);
  assert.deepEqual(kb.neighbours(['mn']), [{ key: 'mn', distance: 0 }]);
  assert.deepEqual(kb.heads(), []);
  assert.deepEqual(
    kb.history(1).map((e) => [e.change, e.status, e.text]),
    [['add', 'active', 'unu'], ['undo', 'retired', 'unu']],
  );
  // The number of a retired entry is not given again, and the entry cannot return without its node.
  assert.throws(() => revise(kb, 1, 'update', { text: 'unu' }), /there is no node mn\/colocviu/);
  assert.equal(kb.batch(META, (tx) => tx.add('mn', {})).result.lineage, 3);
});

test('kb undo: a revised entry gets back the content and status it had before the batch', () => {
  const fields = { kind: 'event', when: [{ type: 'at', date: '2030-11-15' }], groups: ['901'], text: 'unu' };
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

test('store: clearAll empties the knowledge base and its audit, clearNamespace does not', () =>
  withFile((store, raw) => {
    const { kb } = store;
    const fill = () =>
      kb.batch(META, (tx) => {
        tx.ensureNode(COLOCVIU);
        tx.addAlias('colocviu', 'mn/colocviu');
        return tx.add('mn/colocviu', {
          text: 'unu',
          when: [{ type: 'tbd' }],
          groups: ['901'],
          urls: [{ label: 'Formular', url: 'https://example.org/f' }],
        });
      }).result;
    fill();
    kb.undo(META);
    fill();
    kb.setWeeks([{ n: 1, monday: '2030-09-30' }]);
    store.kv.set('ns', 'k', 1);

    assert.equal(store.clearNamespace('ns'), 1);
    assert.equal(kb.heads().length, 1);

    store.kv.set('ns', 'k', 1);
    assert.equal(store.clearAll(), 4); // one kv row and three entry versions
    const tables = raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'kb!_%' ESCAPE '!'").all();
    for (const { name } of tables.filter((t) => !t.name.startsWith('kb_fts')))
      assert.equal(raw.prepare(`SELECT count(*) AS n FROM ${name}`).get().n, 0, name);
    assert.deepEqual(kb.search('unu'), []);

    assert.equal(fill().lineage, 1);
    assert.throws(() => raw.exec('DELETE FROM kb_audit'), /append-only/); // the guard is back
  }));
