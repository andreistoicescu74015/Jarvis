import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languageOf, WORDS } from '../src/kb/words.js';

test('languageOf: goes by the small words of a question', () => {
  for (const q of ['when is the atlas meeting?', 'What is on tomorrow', 'link to the files', 'next week', 'chemistry exam', 'canteen', 'atlas deadlines', 'atlas due']) assert.equal(languageOf(q), 'en', q);
  for (const q of ['când e ședința la atlas?', 'cand e atlas meeting', 'ce avem maine', 'linkul pentru files', 'atlas', 'examen chimie', 'ce deadlines avem', '']) assert.equal(languageOf(q), 'ro', q);
});

test('WORDS: both languages have every text', () => {
  assert.deepEqual(Object.keys(WORDS.ro), Object.keys(WORDS.en));
});
