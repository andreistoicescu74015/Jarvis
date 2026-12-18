import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatOp, parseStatements } from '../src/kb/syntax.js';

const today = '2026-11-10';
const parse = (...lines) => parseStatements(lines.join('\n'), { today });

/** The only op of a text without errors. */
const one = (...lines) => {
  const { ops, errors } = parse(...lines);
  assert.deepEqual(errors, []);
  assert.equal(ops.length, 1);
  return ops[0];
};

/** The errors of a text, which must not give an op. */
const errorsOf = (...lines) => {
  const { ops, errors } = parse(...lines);
  assert.deepEqual(ops, []);
  return errors;
};
const codesOf = (...lines) => errorsOf(...lines).map((e) => e.code);

test('parseStatements: reads statements of every verb, separated by a blank line or the next verb', () => {
  const { ops, errors } = parse(
    'add tais/test-2',
    'kind: event',
    'when: vin 20.11 14:00-16:00 (321, 323)',
    'when: 20.11 16:00 (322)',
    'where: A02 LEU',
    'points: 25',
    'text: Patru foi cu notite sunt permise.',
    '  A doua linie a textului.',
    'url: Calendar = https://example.org/x',
    '',
    'move mn/colocviu',
    'was: week 11-12',
    'when: week 13-14',
    'cancel #12',
    'alias mn',
    'to: metode numerice, metode',
    '',
    '',
    'link tais/test-2',
    'to: room/A02, Group/321',
    'retire #7',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(ops, [
    {
      verb: 'add',
      target: { key: 'tais/test-2' },
      fields: {
        kind: 'event',
        when: [
          { type: 'at', date: '2026-11-20', start: '14:00', end: '16:00', groups: ['321', '323'] },
          { type: 'at', date: '2026-11-20', start: '16:00', groups: ['322'] },
        ],
        where: 'A02 LEU',
        points: 25,
        text: 'Patru foi cu notite sunt permise.\nA doua linie a textului.',
        urls: [{ label: 'Calendar', url: 'https://example.org/x' }],
      },
      line: 1,
    },
    {
      verb: 'move',
      target: { key: 'mn/colocviu' },
      fields: { when: [{ type: 'week', weekFrom: 13, weekTo: 14 }] },
      was: { when: [{ type: 'week', weekFrom: 11, weekTo: 12 }] },
      line: 11,
    },
    { verb: 'cancel', target: { lineage: 12 }, fields: {}, line: 14 },
    { verb: 'alias', target: { key: 'mn' }, fields: {}, to: ['metode numerice', 'metode'], line: 15 },
    { verb: 'link', target: { key: 'tais/test-2' }, fields: {}, to: ['room/a02', 'group/321'], line: 19 },
    { verb: 'retire', target: { lineage: 7 }, fields: {}, line: 21 },
  ]);
});

test('parseStatements: an empty input has no statements', () => {
  for (const text of ['', ' \n\r\n\t\n', undefined]) assert.deepEqual(parseStatements(text, { today }), { ops: [], errors: [] });
});

test('parseStatements: case does not matter for verbs, names and closed values', () => {
  const op = one('ADD TAIS/Test 2', 'Kind: DEADLINE', 'WHEN: Vin 20.11 23:59', 'Certainty: Tentative', 'Until: 30.11', 'For: 321, 321/2');
  assert.deepEqual(op.target, { key: 'tais/test-2' });
  assert.deepEqual(op.fields, {
    kind: 'deadline',
    when: [{ type: 'at', date: '2026-11-20', start: '23:59' }],
    certainty: 'tentative',
    until: '2026-11-30',
    groups: ['321', '321/2'],
  });
});

test('parseStatements: reads what phones write', () => {
  const { ops, errors } = parseStatements(
    [
      'update\u00a0mn/colocviu',
      '*when:* 20.11\u00a014:00\u201316:00',
      '*where*: A02\u00a0LEU',
      'text: *Atentie*: \u201enotite\u201d \u2014 da',
      '',
      'retire \u201cmn/curs\u201d',
    ].join('\r\n'),
    { today },
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(ops[0].fields, {
    when: [{ type: 'at', date: '2026-11-20', start: '14:00', end: '16:00' }],
    where: 'A02 LEU',
    text: '*Atentie*: \u201enotite\u201d \u2014 da', // the text stays as it was typed
  });
  assert.deepEqual(ops[1], { verb: 'retire', target: { key: 'mn/curs' }, fields: {}, line: 6 });
});

test('parseStatements: what continues a text, and what ends it', () => {
  const op = one(
    'add mn/reguli',
    'text:',
    'Atentie: fara telefoane',
    '14:00 este ora limita',
    '  when: nu este un camp',
    '\tcancel #3',
    'note: prima',
    'a doua',
  );
  assert.deepEqual(op.fields, {
    text: 'Atentie: fara telefoane\n14:00 este ora limita\nwhen: nu este un camp\ncancel #3',
    note: 'prima\na doua',
  });
  // Without the indentation a verb line starts a statement.
  assert.equal(parse('add mn/reguli', 'text: unu', 'cancel #3').ops.length, 2);
});

test('parseStatements: an indented line continues the other fields too', () => {
  const op = one('add mn/curs', 'when: every fri', '  16:00-18:00', 'where: A02', '  LEU');
  assert.deepEqual(op.fields, { when: [{ type: 'weekly', weekday: 5, start: '16:00', end: '18:00' }], where: 'A02 LEU' });
});

test('parseStatements: was is a time when all of it reads as one, else a place', () => {
  const was = (text) => one('cancel mn/curs', `was: ${text}`).was;
  assert.deepEqual(was('week 11-12'), { when: [{ type: 'week', weekFrom: 11, weekTo: 12 }] });
  assert.deepEqual(was('A02 LEU'), { where: 'A02 LEU' });
  assert.deepEqual(was('20.11 14:00 A02'), { where: '20.11 14:00 A02' });
});

test('parseStatements: addresses', () => {
  const url = (text) => one('add mn/link', `url: ${text}`).fields.urls;
  assert.deepEqual(url('https://example.org/a?b=https://c'), [{ label: '', url: 'https://example.org/a?b=https://c' }]);
  assert.deepEqual(url('Note = v2 =http://example.org/?a=1'), [{ label: 'Note = v2', url: 'http://example.org/?a=1' }]);
  assert.equal(one('add mn/link', 'url: https://example.org/1', 'url: https://example.org/2').fields.urls.length, 2);
  for (const bad of ['example.org', 'ftp://example.org', 'Grup = example.org', 'javascript:alert(1)', 'https://example.org si altele', 'https://', 'a = https://x y']) {
    assert.deepEqual(errorsOf('add mn/link', `url: ${bad}`), [{ line: 2, code: 'bad-url', value: bad, field: 'url' }], bad);
  }
});

test('parseStatements: points', () => {
  const points = (text) => one('update #4', `points: ${text}`).fields.points;
  assert.equal(points('0'), 0);
  assert.equal(points('2,5'), 2.5);
  assert.equal(points('0.50'), 0.5);
  for (const bad of ['-1', '25p', '1e3', '99999']) assert.deepEqual(codesOf('update #4', `points: ${bad}`), ['bad-points'], bad);
});

test('parseStatements: targets', () => {
  const bad = (line) => errorsOf(line, 'to: x', 'text: y').find((e) => e.code === 'bad-target');
  assert.deepEqual(bad('add #12'), { line: 1, code: 'bad-target', value: '#12', verb: 'add' });
  assert.deepEqual(bad('alias #12'), { line: 1, code: 'bad-target', value: '#12', verb: 'alias' });
  assert.deepEqual(bad('link'), { line: 1, code: 'bad-target', value: '', verb: 'link' });
  for (const target of ['#', '#0', '#1a', '???', 'a/b/c/d']) {
    assert.deepEqual(errorsOf(`retire ${target}`), [{ line: 1, code: 'bad-target', value: target, verb: 'retire' }]);
  }
});

test('parseStatements: which fields a verb takes and needs', () => {
  const rejected = (line, field) => errorsOf(line, field).find((e) => e.code === 'field-not-allowed');
  assert.deepEqual(rejected('retire #1', 'note: x'), { line: 2, code: 'field-not-allowed', value: 'note', verb: 'retire' });
  for (const [line, field] of [['add a', 'was: A02'], ['add a', 'to: b'], ['move a', 'text: x'], ['cancel a', 'when: tbd'], ['link a', 'url: https://example.org'], ['alias a', 'was: A02']]) {
    assert.ok(rejected(line, field), `${line} / ${field}`);
  }
  assert.deepEqual(errorsOf('add mn', 'where: A02'), [{ line: 1, code: 'missing-field', value: 'add', anyOf: ['when', 'text', 'url'] }]);
  assert.deepEqual(errorsOf('move mn', 'was: A02')[0].anyOf, ['when', 'where']);
  assert.deepEqual(errorsOf('link mn')[0].anyOf, ['to']);
  for (const verb of ['update', 'fix']) assert.deepEqual(codesOf(`${verb} mn`, 'was: A02'), ['missing-field'], verb);
});

test('parseStatements: errors in names and lines', () => {
  assert.deepEqual(errorsOf('adauga mn/curs', 'when: 31.11'), [
    { line: 1, code: 'unknown-verb', value: 'adauga' },
    { line: 2, code: 'bad-date', value: '31.11', field: 'when' }, // the fields under it are still checked
  ]);
  assert.deepEqual(errorsOf('retire mn', 'unde: A02', '  LEU'), [{ line: 2, code: 'unknown-field', value: 'unde' }]);
  assert.deepEqual(errorsOf('retire mn', '  de tot', 'gata'), [
    { line: 2, code: 'unexpected-line', value: 'de tot' },
    { line: 3, code: 'unexpected-line', value: 'gata' },
  ]);
  // A blank line between the target and its fields leaves the fields without a statement.
  assert.deepEqual(errorsOf('add mn', '', 'when: tbd', 'where: A02'), [
    { line: 1, code: 'missing-field', value: 'add', anyOf: ['when', 'text', 'url'] },
    { line: 3, code: 'unexpected-line', value: 'when: tbd' },
  ]);
  assert.deepEqual(codesOf('constructor x'), ['unknown-verb']);
});

test('parseStatements: errors in values carry the field and the details', () => {
  const error = (field) => {
    const [first, ...others] = errorsOf('update mn', field);
    assert.deepEqual(others, []);
    return first;
  };
  assert.deepEqual(error('kind: exam'), {
    line: 2,
    code: 'bad-value',
    value: 'exam',
    field: 'kind',
    allowed: ['event', 'deadline', 'rule', 'link', 'grades', 'info'],
  });
  assert.deepEqual(error('certainty: sigur').allowed, ['confirmed', 'tentative']);
  assert.deepEqual(error('when: joi 20.11'), {
    line: 2,
    code: 'weekday-mismatch',
    value: 'joi 20.11',
    field: 'when',
    expected: 5,
    date: '2026-11-20',
  });
  assert.deepEqual(error('when: 20.11 (32x)'), { line: 2, code: 'bad-group', value: '32x', field: 'when' });
  assert.deepEqual(error('for: 321, toti'), { line: 2, code: 'bad-group', value: 'toti', field: 'for' });
  assert.deepEqual(error('until: week 7'), { line: 2, code: 'bad-date', value: 'week 7', field: 'until' });
  assert.deepEqual(error('where:'), { line: 2, code: 'empty-value', value: '', field: 'where' });
  assert.deepEqual(errorsOf('link mn', 'to: tais, #4'), [{ line: 2, code: 'bad-key', value: '#4', field: 'to' }]);
  assert.deepEqual(errorsOf('alias mn', 'to: metode,, numerice'), [{ line: 2, code: 'bad-key', value: '', field: 'to' }]);
  assert.deepEqual(errorsOf('update mn', 'where: A02', 'where: A03'), [{ line: 3, code: 'duplicate-field', value: 'where' }]);
});

test('parseStatements: reports every error in line order and keeps the statements without one', () => {
  const { ops, errors } = parse('add a', 'when: 31.11', 'ceva', 'points: x', '', 'retire #2', '', 'move b');
  assert.deepEqual(errors.map((e) => [e.line, e.code]), [
    [2, 'bad-date'],
    [3, 'unexpected-line'],
    [4, 'bad-points'],
    [8, 'missing-field'],
  ]);
  assert.deepEqual(ops, [{ verb: 'retire', target: { lineage: 2 }, fields: {}, line: 6 }]);
});

test('formatOp: the canonical text reads back to the same op, for every verb', () => {
  const everyField = [
    'kind: rule',
    'when: vin 20.11 14-16 (321, 322/1)',
    'when: sapt 13-14',
    'when: in fiecare marti 8:00',
    'when: tbd',
    'where: A02 LEU',
    'for: 321,321/2',
    'certainty: tentative',
    'until: 30.11',
    'points: 2,50',
    'text: when: 19.11',
    '  cancel #12',
    '  when: 20.11 14:00',
    '  *text:* ultima',
    'note: add mn/curs',
    '  retire',
    'url: https://example.org/a',
    'url: Orar = x = https://example.org/b',
  ];
  const ops = [
    one('add tais/test-2', ...everyField),
    one('update #12', 'was: 20.11 14:00 (321)', ...everyField),
    one('fix mn', 'was: A02', 'points: 0'),
    one('move mn/colocviu', 'was: week 11-12', 'when: week 13-14', 'where: online'),
    one('cancel #3', 'was: tbd', 'note: unu', 'doi'),
    one('retire mn'),
    one('link mn/colocviu', 'to: room/ED205, group/321/2'),
    one('alias mn', 'to: Metode   numerice, M.N.'),
  ];
  for (const op of ops) assert.deepEqual(one(formatOp(op)), op, formatOp(op));
  // The year is written out, so the day on which the text is read again does not matter.
  const later = parseStatements(formatOp(ops[1]), { today: '2031-05-05' });
  assert.deepEqual(later, { ops: [ops[1]], errors: [] });
});

test('formatOp: the canonical text', () => {
  const op = one('FIX #12', 'text: unu', 'doi', 'WHEN: vineri 20 noiembrie, 14-16', 'was: A02', 'until: 30.11');
  assert.equal(
    formatOp(op),
    ['fix #12', 'was: A02', 'when: fri 20.11.2026 14:00-16:00', 'until: mon 30.11.2026', 'text: unu', '  doi'].join('\n'),
  );
});
