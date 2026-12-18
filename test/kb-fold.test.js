import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, toKey } from '../src/kb/fold.js';

test('fold: drops case, diacritics (comma and cedilla forms) and extra spaces', () => {
  assert.equal(fold('  Pregătire   ȘI ţinută '), 'pregatire si tinuta');
  assert.equal(fold(undefined), '');
});

test('toKey: folds each segment and joins its words with dashes', () => {
  assert.equal(toKey('TAIS/Test 2'), 'tais/test-2');
  assert.equal(toKey('Metode numerice'), 'metode-numerice');
  assert.equal(toKey('group/321/2'), 'group/321/2');
});

test('toKey: refuses what cannot name a node', () => {
  for (const bad of ['', '/', 'mn/', 'mn//x', 'a/b/c/d', '???', undefined]) assert.equal(toKey(bad), '', String(bad));
});
