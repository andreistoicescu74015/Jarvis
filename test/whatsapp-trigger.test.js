import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionToPrefix } from '../src/whatsapp/trigger.js';

// The bot has two ids. In groups a mention of it usually carries the LID.
const opts = { selfIds: ['1234@s.whatsapp.net', '5678@lid'], prefix: 'jarvis' };

test('trigger: a mention of the bot at the start, by either of its ids, becomes the prefix', () => {
  assert.equal(mentionToPrefix('@1234 ping', opts), 'jarvis ping');
  assert.equal(mentionToPrefix(' @5678 ping', opts), 'jarvis ping');
  assert.equal(mentionToPrefix('@5678', opts), 'jarvis');
  // Line breaks and indentation carry meaning in a command written on several lines.
  assert.equal(mentionToPrefix('@1234 announce\nadd atlas/invoice\ntext: one\n  two', opts), 'jarvis announce\nadd atlas/invoice\ntext: one\n  two');
});

test('trigger: every other text stays as it is', () => {
  for (const text of ['ask @1234 about it', '@9999 ping', 'jarvis admin add @1234', 'ping', '']) assert.equal(mentionToPrefix(text, opts), text);
  assert.equal(mentionToPrefix('@1234 ping', { ...opts, selfIds: [] }), '@1234 ping');
});
