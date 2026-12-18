import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeKey, isEverydayWord } from '../src/kb/label.js';

test('describeKey: names a node from the key an admin typed', () => {
  const cases = [
    ['mn', 'subject', 'MN'],
    ['pedagogie', 'subject', 'Pedagogie'],
    ['tais/test-2', 'assessment', 'Test 2 TAIS'],
    ['mn/consultatii', 'activity', 'Consultații MN'],
    ['cel/regula', 'topic', 'Regula CEL'],
    ['mn/proiect/cerinta', 'assessment', 'Proiect cerinta MN'],
    ['room/ed205', 'room', 'ED205'],
    ['group/321/2', 'group', 'Grupa 321/2'],
  ];
  for (const [key, kind, label] of cases) assert.deepEqual(describeKey(key), { key, kind, label });
});

test('isEverydayWord: an acronym that is also a common word, however it is typed', () => {
  assert.equal(isEverydayWord('CEL'), true);
  assert.equal(isEverydayWord('și'), true);
  assert.equal(isEverydayWord('mn'), false);
});
