import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConsent, isSmallTalk, isSure, languageIn, languageOf, smallTalkIn, WORDS } from '../src/kb/words.js';

test('languageOf: goes by the small words of a question', () => {
  for (const q of ['when is the atlas meeting?', 'What is on tomorrow', 'link to the files', 'next week', 'chemistry exam', 'canteen', 'atlas deadlines', 'atlas due', 'exams', 'set a reminder', 'I am in group 101', 'I\u2019m in 101', 'group 101']) assert.equal(languageOf(q), 'en', q);
  for (const q of ['când e ședința la atlas?', 'cand e atlas meeting', 'ce avem maine', 'linkul pentru files', 'atlas', 'examen chimie', 'ce deadlines avem', 'grupa 101', 'am laborator in grupa 101?', '']) assert.equal(languageOf(q), 'ro', q);
});

test('languageIn: a message that shows no language has none', () => {
  for (const text of ['atlas', 'ok', '12.01', 'pingg', 'Orion?']) assert.equal(languageIn(text), undefined, text);
});

test('smallTalkIn: tells thanks from a question without what it is about, and from one about the bot', () => {
  const all = (kind, texts) => {
    for (const text of texts) assert.deepEqual([isSmallTalk(text), smallTalkIn(text)], [true, kind], text);
  };
  all('thanks', ['mersi', 'mulțumesc mult!', 'ok', 'super, ms', 'thank you very much', 'great']);
  all('bye', ['noapte bună', 'pa', 'bye', 'good night', 'la revedere', 'pe curând', 'mersi, pa']);
  all('dangling', ['și unde?', 'când?', 'and when is it?', 'where?', 'cât costă?', 'sigur?', 'e confirmat?', 'is that certain?', 'is it confirmed?', 'în ce zi exact?']);
  all('bot', ['salut', 'bună ziua', 'good morning', 'cine ești?', 'who are you?', 'ce poți să faci?', 'how does this work?', 'cum te folosesc?', 'help me', 'ești acolo?']);
  for (const text of ['când e ședința atlas?', 'mersi, și restanța?', 'cafea']) assert.deepEqual([isSmallTalk(text), smallTalkIn(text)], [false, undefined], text);
});

test('smallTalkIn: somebody who does not know yet how to ask, when nothing was found', () => {
  const all = (kind, texts) => {
    for (const text of texts) assert.deepEqual([isSmallTalk(text), smallTalkIn(text)], [false, kind], text);
  };
  all('bot', ['nu înțeleg', "I don't understand", 'pot să te întreb ceva în privat?', 'can I write to you in private?', 'ce pot să te întreb?', 'ce informații ai?', 'info', 'subiecte', 'I am new here', 'cine te-a făcut?', 'show me everything', 'fă-mi un rezumat', 'are you a real person?']);
  all('dangling', ['what day?', 'și restul?', 'arată-le și pe celelalte 4', 'anything else?', 'și sala?', 's-a schimbat sala?', 'is it cancelled?', 's-a anulat?']);
});

test('isSure: a word that asks how certain something is', () => {
  for (const word of ['sigur', 'sigura', 'confirmat', 'confirmata', 'sure', 'certain', 'confirmed']) assert.equal(isSure(word), true, word);
  for (const word of ['cand', 'where', 'siguranta', 'confirm']) assert.equal(isSure(word), false, word);
});

test('isConsent: only words that agree', () => {
  for (const text of ['', 'mersi', 'e bine', 'please', 'ok thanks', 'da', 'save it', 'salveaz-o', 'confirm', 'go ahead', 'așa e', "that's right", 'poți să salvezi', '👍']) assert.equal(isConsent(text), true, text);
  for (const text of ['dar la ora 12', 'nu', 'the orion one', 'but not the first', 'doar prima', 'only that', 'fără oră', 'la nouă', 'dacă e sigur', 'where', 'correct it', 'corectează']) assert.equal(isConsent(text), false, text);
});

test('WORDS: both languages have every text', () => {
  assert.deepEqual(Object.keys(WORDS.ro), Object.keys(WORDS.en));
});
