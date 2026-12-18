import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mentionsBot,
  startsWithPrefix,
  stripBotMention,
  resolveAddressing,
} from '../src/whatsapp/trigger.js';

const SELF = '1234@s.whatsapp.net';

test('trigger: mentionsBot matches the bot LID-aware, ignores absence/empty self', () => {
  assert.equal(mentionsBot([SELF], '1234:7@s.whatsapp.net'), true); // device suffix tolerated
  assert.equal(mentionsBot(['9@s.whatsapp.net'], SELF), false);
  assert.equal(mentionsBot([], SELF), false);
  assert.equal(mentionsBot([SELF], ''), false);
  assert.equal(mentionsBot(undefined, SELF), false);
});

test('trigger: startsWithPrefix is case-insensitive and exact-or-space', () => {
  assert.equal(startsWithPrefix('jarvis ping', 'jarvis'), true);
  assert.equal(startsWithPrefix('JARVIS', 'jarvis'), true);
  assert.equal(startsWithPrefix('jarvisx ping', 'jarvis'), false);
  assert.equal(startsWithPrefix('hello', 'jarvis'), false);
});

test('trigger: startsWithPrefix tolerates any whitespace after the prefix (tab, NBSP)', () => {
  const tab = String.fromCharCode(9);
  const nbsp = String.fromCharCode(160);
  assert.equal(startsWithPrefix(`jarvis${tab}ping`, 'jarvis'), true);
  assert.equal(startsWithPrefix(`jarvis${nbsp}ping`, 'jarvis'), true);
  assert.equal(startsWithPrefix('jarvisping', 'jarvis'), false); // no whitespace boundary, not addressed
});

test('trigger: stripBotMention removes the bot @mention token(s)', () => {
  assert.equal(stripBotMention('@1234 ping', SELF), 'ping');
  assert.equal(stripBotMention('hey @1234 there', SELF), 'hey there');
  assert.equal(stripBotMention('@1234 ping', '1234:5@s.whatsapp.net'), 'ping'); // self has device suffix
  assert.equal(stripBotMention('no mention here', SELF), 'no mention here');
  // Line breaks and indentation carry meaning in a command written on several lines.
  assert.equal(stripBotMention('@1234  anunt\nadd atlas/invoice\ntext: unu\n  doi', SELF), 'anunt\nadd atlas/invoice\ntext: unu\n doi');
});

test('trigger: resolveAddressing - a group message has to call the bot', () => {
  const at = (msg) => resolveAddressing({ level: 'group', mentionedJid: [], ...msg }, { selfId: SELF, prefix: 'jarvis' });
  assert.deepEqual(at({ text: 'jarvis ping' }), { handle: true, named: true, bare: false, text: 'jarvis ping' });
  assert.deepEqual(at({ text: '@1234 ping', mentionedJid: [SELF] }), { handle: true, named: true, bare: true, text: 'ping' });
  assert.equal(at({ text: 'jarvis ping', mentionedJid: [SELF] }).text, 'jarvis ping'); // the prefix wins
  assert.equal(at({ text: 'ping' }).handle, false);
});

test('trigger: resolveAddressing - in a private chat every message with text is for the bot', () => {
  const at = (text) => resolveAddressing({ level: 'private', text }, { selfId: SELF, prefix: 'jarvis' });
  assert.deepEqual(at('ping'), { handle: true, named: false, bare: true, text: 'ping' });
  assert.deepEqual(at('jarvis ping'), { handle: true, named: true, bare: false, text: 'jarvis ping' });
  assert.equal(at('  ').handle, false); // a photo with an empty caption
});

// The bot has two id forms; in v7 groups a mention of it usually arrives as the LID,
// while sock.user.id is the phone-number JID. Matching must consider both.
const PN = '1234@s.whatsapp.net';
const LID = '5678@lid';

test('trigger: mentionsBot matches across the bot phone-number and LID forms', () => {
  assert.equal(mentionsBot([LID], [PN, LID]), true); // mention is the LID form
  assert.equal(mentionsBot([PN], [PN, LID]), true); // mention is the phone-number form
  assert.equal(mentionsBot([LID], PN), false); // the old single phone-number self misses a LID mention (the bug)
  assert.equal(mentionsBot(['9@lid'], [PN, LID]), false); // someone else
});

test('trigger: stripBotMention removes whichever self id form was rendered', () => {
  assert.equal(stripBotMention('@5678 ping', [PN, LID]), 'ping'); // LID-rendered mention
  assert.equal(stripBotMention('@1234 ping', [PN, LID]), 'ping'); // phone-number-rendered mention
});

test('trigger: resolveAddressing detects a LID @mention of the bot', () => {
  const r = resolveAddressing({ text: '@5678 ping', level: 'group', mentionedJid: [LID] }, { selfId: [PN, LID], prefix: 'jarvis' });
  assert.deepEqual(r, { handle: true, named: true, bare: true, text: 'ping' });
});
