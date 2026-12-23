import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionToName } from '../src/whatsapp/trigger.js';

// The bot has two ids. In groups a mention of it usually carries the LID.
const ids = ['1234@s.whatsapp.net', '5678@lid'];

test('trigger: a mention of the bot at the start, by either of its ids, becomes its name', () => {
  assert.equal(mentionToName('@1234 ping', ids), 'jarvis ping');
  assert.equal(mentionToName(' @5678 ping', ids), 'jarvis ping');
  assert.equal(mentionToName('@5678', ids), 'jarvis');
  // Line breaks and indentation carry meaning in a command written on several lines.
  assert.equal(mentionToName('@1234 save\nadd atlas/invoice\ntext: one\n  two', ids), 'jarvis save\nadd atlas/invoice\ntext: one\n  two');
});

test('trigger: a greeting before the mention stays, because it shows the language', () => {
  assert.equal(mentionToName('Salut @1234, când e examenul?', ids), 'Salut jarvis, când e examenul?');
  assert.equal(mentionToName('Good morning, @5678 help', ids), 'Good morning, jarvis help');
});

test('trigger: every other text stays as it is', () => {
  for (const text of ['ask @1234 about it', '@9999 ping', 'jarvis admin add @1234', 'ping', '']) assert.equal(mentionToName(text, ids), text);
  assert.equal(mentionToName('@1234 ping', []), '@1234 ping');
});
