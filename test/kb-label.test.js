import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEverydayWord, labelFor } from '../src/kb/label.js';

test('labelFor: the subject, then what it is about, as the admin wrote them', () => {
  const cases = [
    ['hr', undefined, 'HR'],
    ['atlas', undefined, 'Atlas'],
    ['atlas/report-2', undefined, 'Atlas: report 2'],
    ['atlas/sedinta', undefined, 'Atlas: ședință'], // the usual words get their diacritics back
    ['atlas/adeverinta', undefined, 'Atlas: adeverință'],
    ['atlas/sedinta-saptamanala', 'ședință săptămânală', 'Atlas: ședință săptămânală'],
    ['resurse-umane', 'Resurse Umane', 'Resurse Umane'],
    ['room', undefined, 'Room'],
    ['atlas/plan/draft', undefined, 'Atlas: plan: draft'],
    ['constructor', undefined, 'Constructor'], // a word that every object in JavaScript has
    ['atlas/constructor', undefined, 'Atlas: constructor'],
  ];
  for (const [key, typed, label] of cases) assert.equal(labelFor(key, { typed }), label, key);
  assert.equal(labelFor('atlas/plan', { parent: 'The Atlas project' }), 'The Atlas project: plan');
});

test('isEverydayWord: a name that is also a common word, however it is typed', () => {
  assert.equal(isEverydayWord('LA'), true);
  assert.equal(isEverydayWord('și'), true);
  assert.equal(isEverydayWord('atlas'), false);
});
