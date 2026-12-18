import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, toKey } from '../src/kb/fold.js';

test('fold: drops case, diacritics (comma and cedilla forms) and extra spaces', () => {
  assert.equal(fold('  Ședință   ȘI ţinută '), 'sedinta si tinuta');
  assert.equal(fold(undefined), '');
});

test('toKey: folds each segment and joins its words with dashes', () => {
  assert.equal(toKey('Orion/Report 2'), 'orion/report-2');
  assert.equal(toKey('New office'), 'new-office');
  assert.equal(toKey('group/101/2'), 'group/101/2');
});

test('toKey: refuses what cannot name a node', () => {
  for (const bad of ['', '/', 'atlas/', 'atlas//x', 'a/b/c/d', '???', undefined]) assert.equal(toKey(bad), '', String(bad));
});
