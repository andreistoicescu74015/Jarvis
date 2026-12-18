import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeKey, isEverydayWord } from '../src/kb/label.js';

test('describeKey: names a node from the key an admin typed', () => {
  const cases = [
    ['hr', 'subject', 'HR'],
    ['atlas', 'subject', 'Atlas'],
    ['atlas/report-2', 'activity', 'Report 2 Atlas'],
    ['atlas/sedinta', 'activity', 'Ședință Atlas'],
    ['hr/cleaning', 'topic', 'Cleaning HR'],
    ['atlas/plan/draft', 'activity', 'Plan draft Atlas'],
    ['room/b12', 'room', 'B12'],
    ['group/101/2', 'group', 'Group 101/2'],
  ];
  for (const [key, kind, label] of cases) assert.deepEqual(describeKey(key), { key, kind, label });
});

test('isEverydayWord: a name that is also a common word, however it is typed', () => {
  assert.equal(isEverydayWord('LA'), true);
  assert.equal(isEverydayWord('și'), true);
  assert.equal(isEverydayWord('atlas'), false);
});
