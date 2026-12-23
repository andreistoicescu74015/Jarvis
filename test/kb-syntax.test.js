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
    'add orion/report-2',
    'kind: event',
    'when: vin 20.11 14:00-16:00 (101, 103)',
    'when: 20.11 16:00 (102)',
    'where: Room 2',
    'points: 25',
    'text: Bring the printed copies.',
    '  A second line.',
    'url: Calendar = https://example.org/x',
    '',
    'move atlas/review',
    'was: week 11-12',
    'when: week 13-14',
    'cancel #12',
    'alias atlas',
    'to: new office, office',
    '',
    '',
    'link orion/report-2',
    'to: room/B12, Group/101',
    'retire #7',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(ops, [
    {
      verb: 'add',
      target: { key: 'orion/report-2' },
      fields: {
        kind: 'event',
        when: [
          { type: 'at', date: '2026-11-20', start: '14:00', end: '16:00', groups: ['101', '103'] },
          { type: 'at', date: '2026-11-20', start: '16:00', groups: ['102'] },
        ],
        where: 'Room 2',
        points: 25,
        text: 'Bring the printed copies.\nA second line.',
        urls: [{ label: 'Calendar', url: 'https://example.org/x' }],
      },
      line: 1,
    },
    {
      verb: 'move',
      target: { key: 'atlas/review' },
      fields: { when: [{ type: 'week', weekFrom: 13, weekTo: 14 }] },
      was: { when: [{ type: 'week', weekFrom: 11, weekTo: 12 }] },
      line: 11,
    },
    { verb: 'cancel', target: { lineage: 12 }, fields: {}, line: 14 },
    { verb: 'alias', target: { key: 'atlas' }, fields: {}, to: ['new office', 'office'], line: 15 },
    { verb: 'link', target: { key: 'orion/report-2' }, fields: {}, to: ['room/b12', 'group/101'], line: 19 },
    { verb: 'retire', target: { lineage: 7 }, fields: {}, line: 21 },
  ]);
});

test('parseStatements: an empty input has no statements', () => {
  for (const text of ['', ' \n\r\n\t\n', undefined]) assert.deepEqual(parseStatements(text, { today }), { ops: [], errors: [] });
});

test('parseStatements: case does not matter for verbs, names and closed values', () => {
  const op = one('ADD Orion/Report 2', 'Kind: DEADLINE', 'WHEN: Vin 20.11 23:59', 'Certainty: Tentative', 'Until: 30.11', 'For: 101, 101/2');
  assert.deepEqual(op.target, { key: 'orion/report-2', name: 'Orion/Report 2' }); // the name is how a new key is shown
  assert.deepEqual(op.fields, {
    kind: 'deadline',
    when: [{ type: 'at', date: '2026-11-20', start: '23:59' }],
    certainty: 'tentative',
    until: '2026-11-30',
    groups: ['101', '101/2'],
  });
});

test('parseStatements: reads what phones write', () => {
  const { ops, errors } = parseStatements(
    [
      'update\u00a0mn/review',
      '*when:* 20.11\u00a014:00\u201316:00',
      '*where*: Room\u00a02',
      'text: *Important*: \u201eprinted\u201d \u2014 da',
      '',
      'retire \u201catlas/meeting\u201d',
    ].join('\r\n'),
    { today },
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(ops[0].fields, {
    when: [{ type: 'at', date: '2026-11-20', start: '14:00', end: '16:00' }],
    where: 'Room 2',
    text: '*Important*: \u201eprinted\u201d \u2014 da', // the text stays as it was typed
  });
  assert.deepEqual(ops[1], { verb: 'retire', target: { key: 'atlas/meeting' }, fields: {}, line: 6 });
});

test('parseStatements: what continues a text, and what ends it', () => {
  const op = one(
    'add atlas/rules',
    'text:',
    'Important: bring a badge',
    '14:00 is the latest',
    '  when: nu este un camp',
    '\tcancel #3',
    'note: prima',
    'a doua',
  );
  assert.deepEqual(op.fields, {
    text: 'Important: bring a badge\n14:00 is the latest\nwhen: nu este un camp\ncancel #3',
    note: 'prima\na doua',
  });
  // Without the indentation a verb line starts a statement.
  assert.equal(parse('add atlas/rules', 'text: unu', 'cancel #3').ops.length, 2);
});

test('parseStatements: an indented line continues the other fields too', () => {
  const op = one('add atlas/meeting', 'when: every fri', '  16:00-18:00', 'where: Room', '  2');
  assert.deepEqual(op.fields, { when: [{ type: 'weekly', weekday: 5, start: '16:00', end: '18:00' }], where: 'Room 2' });
});

test('parseStatements: was is a time when all of it reads as one, else a place', () => {
  const was = (text) => one('cancel atlas/meeting', `was: ${text}`).was;
  assert.deepEqual(was('week 11-12'), { when: [{ type: 'week', weekFrom: 11, weekTo: 12 }] });
  assert.deepEqual(was('Room 2'), { where: 'Room 2' });
  assert.deepEqual(was('20.11 14:00 B12'), { where: '20.11 14:00 B12' });
});

test('parseStatements: addresses', () => {
  const url = (text) => one('add atlas/link', `url: ${text}`).fields.urls;
  assert.deepEqual(url('https://example.org/a?b=https://c'), [{ label: '', url: 'https://example.org/a?b=https://c' }]);
  assert.deepEqual(url('Note = v2 =http://example.org/?a=1'), [{ label: 'Note = v2', url: 'http://example.org/?a=1' }]);
  assert.equal(one('add atlas/link', 'url: https://example.org/1', 'url: https://example.org/2').fields.urls.length, 2);
  for (const bad of ['example.org', 'ftp://example.org', 'Grup = example.org', 'javascript:alert(1)', 'https://example.org si altele', 'https://', 'a = https://x y']) {
    assert.deepEqual(errorsOf('add atlas/link', `url: ${bad}`), [{ line: 2, code: 'bad-url', value: bad, field: 'url' }], bad);
  }
});

test('parseStatements: points', () => {
  const points = (text) => one('update #4', `points: ${text}`).fields.points;
  assert.equal(points('0'), 0);
  assert.equal(points('2,5'), 2.5);
  assert.equal(points('0.50'), 0.5);
  for (const text of ['10p', '10 p', '10 puncte', '10 points', '10 Pct']) assert.equal(points(text), 10, text);
  for (const bad of ['-1', '25%', '1e3', '99999', '10 pagini']) assert.deepEqual(codesOf('update #4', `points: ${bad}`), ['bad-points'], bad);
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
  for (const [line, field] of [['add a', 'was: B12'], ['add a', 'to: b'], ['move a', 'text: x'], ['cancel a', 'when: tbd'], ['link a', 'url: https://example.org'], ['alias a', 'was: B12']]) {
    assert.ok(rejected(line, field), `${line} / ${field}`);
  }
  assert.deepEqual(errorsOf('add atlas', 'where: B12'), [{ line: 1, code: 'missing-field', value: 'add', anyOf: ['when', 'text', 'url'] }]);
  assert.deepEqual(errorsOf('move atlas', 'was: B12')[0].anyOf, ['when', 'where']);
  assert.deepEqual(errorsOf('link atlas')[0].anyOf, ['to']);
  for (const verb of ['update', 'fix']) assert.deepEqual(codesOf(`${verb} atlas`, 'was: B12'), ['missing-field'], verb);
});

test('parseStatements: errors in names and lines', () => {
  assert.deepEqual(errorsOf('adauga atlas/meeting', 'when: 31.11'), [
    { line: 1, code: 'unknown-verb', value: 'adauga' },
    { line: 2, code: 'bad-date', value: '31.11', field: 'when' }, // the fields under it are still checked
  ]);
  assert.deepEqual(errorsOf('retire atlas', 'unde: B12', '  second floor'), [{ line: 2, code: 'unknown-field', value: 'unde' }]);
  assert.deepEqual(errorsOf('retire atlas', '  de tot', 'gata'), [
    { line: 2, code: 'unexpected-line', value: 'de tot' },
    { line: 3, code: 'unexpected-line', value: 'gata' },
  ]);
  // A blank line between the target and its fields leaves the fields without a statement.
  assert.deepEqual(errorsOf('add atlas', '', 'when: tbd', 'where: B12'), [
    { line: 1, code: 'missing-field', value: 'add', anyOf: ['when', 'text', 'url'] },
    { line: 3, code: 'unexpected-line', value: 'when: tbd' },
  ]);
  assert.deepEqual(codesOf('constructor x'), ['unknown-verb']);
});

test('parseStatements: a name can be written as answers show it', () => {
  for (const name of ['Fizică: examen', 'Fizică/examen', 'Fizică : examen']) assert.deepEqual(one(`add ${name}`, 'when: tbd').target, { key: 'fizica/examen', name: 'Fizică/examen' }, name);
  for (const line of ['cancel', 'retire', 'update', 'move', 'fix', 'alias', 'link']) {
    const fields = { cancel: [], retire: [], alias: ['to: x'], link: ['to: x'] }[line] ?? ['where: B12'];
    assert.deepEqual(one(`${line} Orion: customer visit`, ...fields).target, { key: 'orion/customer-visit' }, line);
  }
  assert.deepEqual(one('link atlas', 'to: Room: B12, orion/visit').to, ['room/b12', 'orion/visit']);
  assert.deepEqual(errorsOf('retire a: b: c: d'), [{ line: 1, code: 'bad-target', value: 'a: b: c: d', verb: 'retire' }]);
  // A field on the line of the verb is still an error, and not a part of the name.
  assert.deepEqual(errorsOf('add atlas/meeting when: every fri'), [{ line: 1, code: 'one-line', value: 'add atlas/meeting' }]);
  assert.deepEqual(errorsOf('update Atlas: meeting where: B12'), [{ line: 1, code: 'one-line', value: 'update Atlas: meeting' }]);
});

test('parseStatements: a field without its colon is an error, but not under a text', () => {
  assert.deepEqual(errorsOf('add atlas', 'when 20.11 10:00', '  (101)', 'where: B12'), [{ line: 2, code: 'no-colon', value: '20.11 10:00', field: 'when' }]);
  assert.deepEqual(errorsOf('update atlas', 'where: B12', 'FOR 101 and 102'), [{ line: 3, code: 'no-colon', value: '101 and 102', field: 'for' }]);
  assert.deepEqual(errorsOf('add atlas', 'text', 'Bring a laptop.'), [{ line: 2, code: 'no-colon', value: '', field: 'text' }]); // and the line under it is its text
  assert.equal(one('add atlas', 'text: We meet', 'when everybody is here,', 'for one hour').fields.text, 'We meet\nwhen everybody is here,\nfor one hour');
  assert.equal(one('cancel atlas', 'note: Sorry', 'to all of you').fields.note, 'Sorry\nto all of you');
  assert.deepEqual(codesOf('add atlas', 'when: tbd', 'whenever you like'), ['unexpected-line']); // another word
  assert.deepEqual(codesOf('when 20.11 10:00'), ['unknown-verb']); // it belongs to no statement
});

test('parseStatements: several fields on one line are one error, but not in a text', () => {
  assert.deepEqual(errorsOf('add atlas', 'kind: deadline, when: 20.11 23:59; for: 101'), [{ line: 2, code: 'one-line', value: 'kind: deadline, when: 20.11 23:59; for: 101' }]);
  assert.deepEqual(errorsOf('add atlas', 'when: tbd', 'where: B12, note: second floor'), [{ line: 3, code: 'one-line', value: 'where: B12, note: second floor' }]);
  assert.deepEqual(errorsOf('update #1', 'where: Room 2', '  note: No lift.'), [{ line: 2, code: 'one-line', value: 'where: Room 2 note: No lift.' }]); // spaces before it do not make it a part of the place
  assert.equal(one('add atlas', 'text: The form asks for: when: 20.11, where: B12').fields.text, 'The form asks for: when: 20.11, where: B12');
  assert.deepEqual(one('add atlas', 'url: Form = https://example.org/?for:x').fields.urls, [{ label: 'Form', url: 'https://example.org/?for:x' }]);
});

test('parseStatements: a line that names no field is told once, with what belongs to it', () => {
  assert.deepEqual(errorsOf('add atlas', 'detalii: One.', 'Two.', 'when: tbd'), [{ line: 2, code: 'unknown-field', value: 'detalii' }]);
  assert.deepEqual(errorsOf('update atlas', 'până la: 20.11', 'where: B12'), [{ line: 2, code: 'unknown-field', value: 'până la' }]);
  assert.deepEqual(errorsOf('add atlas', 'https://example.org/x'), [{ line: 2, code: 'unexpected-line', value: 'https://example.org/x' }]); // no field "https"
  assert.equal(one('add atlas', 'text: One.', 'detalii: Two.').fields.text, 'One.\ndetalii: Two.');
  // What is missing can be on the line that has to be put right, and is not told then.
  assert.deepEqual(codesOf('add atlas', 'data: 20.11'), ['unknown-field']);
  assert.deepEqual(codesOf('add atlas', 'where: B12', 'kind: exam'), ['missing-field', 'bad-value']);
});

test('parseStatements: errors in values carry the field and the details', () => {
  const error = (field) => {
    const [first, ...others] = errorsOf('update atlas', field);
    assert.deepEqual(others, []);
    return first;
  };
  assert.deepEqual(error('kind: exam'), {
    line: 2,
    code: 'bad-value',
    value: 'exam',
    field: 'kind',
    allowed: ['event', 'deadline', 'rule', 'link', 'info'],
  });
  assert.deepEqual(error('certainty: poate').allowed, ['confirmed', 'tentative']);
  assert.deepEqual(error('when: joi 20.11'), {
    line: 2,
    code: 'weekday-mismatch',
    value: 'joi 20.11',
    field: 'when',
    expected: 5,
    date: '2026-11-20',
  });
  assert.deepEqual(error('when: 20.11 (32x)'), { line: 2, code: 'bad-group', value: '32x', field: 'when' });
  assert.deepEqual(error('for: 101, toti'), { line: 2, code: 'bad-group', value: 'toti', field: 'for' });
  assert.deepEqual(error('until: week 7'), { line: 2, code: 'bad-date', value: 'week 7', field: 'until' });
  assert.deepEqual(error('where:'), { line: 2, code: 'empty-value', value: '', field: 'where' });
  assert.deepEqual(errorsOf('link atlas', 'to: orion, #4'), [{ line: 2, code: 'bad-key', value: '#4', field: 'to' }]);
  assert.deepEqual(errorsOf('alias atlas', 'to: office,, studio'), [{ line: 2, code: 'bad-key', value: '', field: 'to' }]);
  assert.deepEqual(errorsOf('update atlas', 'where: B12', 'where: A03'), [{ line: 3, code: 'duplicate-field', value: 'where' }]);
});

test('parseStatements: a state and a kind can have the words of the answers, in both languages', () => {
  const value = (field, text) => one('update atlas', `${field}: ${text}`).fields[field];
  for (const [field, words] of Object.entries({
    certainty: { confirmed: ['confirmed', 'Confirmat', 'confirmată', 'sigur', 'sure'], tentative: ['tentative', 'neconfirmat', 'Nesigură', 'not confirmed', 'unconfirmed'] },
    kind: { event: ['event', 'eveniment'], deadline: ['Deadline', 'termen', 'due'], rule: ['rule', 'regulă'], info: ['informație', 'information'], link: ['link'] },
  })) for (const [want, texts] of Object.entries(words)) for (const text of texts) assert.equal(value(field, text), want, text);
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
    'when: vin 20.11 14-16 (101, 102/1)',
    'when: sapt 13-14',
    'when: in fiecare marti 8:00',
    'when: tbd',
    'where: Room 2',
    'for: 101,101/2',
    'certainty: tentative',
    'until: 30.11',
    'points: 2,50',
    'text: when: 19.11',
    '  cancel #12',
    '  when: 20.11 14:00',
    '  *text:* ultima',
    'note: add atlas/meeting',
    '  retire',
    'url: https://example.org/a',
    'url: Orar = x = https://example.org/b',
  ];
  const ops = [
    one('add orion/report-2', ...everyField),
    one('update #12', 'was: 20.11 14:00 (101)', ...everyField),
    one('fix atlas', 'was: B12', 'points: 0'),
    one('move atlas/review', 'was: week 11-12', 'when: week 13-14', 'where: online'),
    one('cancel #3', 'was: tbd', 'note: unu', 'doi'),
    one('retire atlas'),
    one('link atlas/review', 'to: room/B25, group/101/2'),
    one('alias atlas', 'to: New   office, N.O.'),
  ];
  for (const op of ops) assert.deepEqual(one(formatOp(op)), op, formatOp(op));
  // The year is written out, so the day on which the text is read again does not matter.
  const later = parseStatements(formatOp(ops[1]), { today: '2031-05-05' });
  assert.deepEqual(later, { ops: [ops[1]], errors: [] });
});

test('formatOp: the canonical text', () => {
  const op = one('FIX #12', 'text: unu', 'doi', 'WHEN: vineri 20 noiembrie, 14-16', 'was: B12', 'until: 30.11');
  assert.equal(
    formatOp(op),
    ['fix #12', 'was: B12', 'when: fri 20.11.2026 14:00-16:00', 'until: mon 30.11.2026', 'text: unu', '  doi'].join('\n'),
  );
});
