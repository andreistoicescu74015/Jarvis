import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toInbound } from '../src/whatsapp/normalize.js';
import { toUserJid } from '../src/whatsapp/identity.js';

const PRIVATE = '1234@s.whatsapp.net';
const GROUP = '111-222@g.us';

test('normalize: a private text message maps to the inbound shape', () => {
  const inbound = toInbound({
    key: { remoteJid: PRIVATE, fromMe: false },
    message: { conversation: 'jarvis ping' },
  });
  assert.deepEqual(inbound, {
    kind: 'message',
    text: 'jarvis ping',
    chatId: PRIVATE,
    sender: PRIVATE,
    level: 'private',
    fromMe: false,
    mentionedJid: [],
    raw: inbound.raw,
  });
});

test('normalize: a group message resolves its sender and its level from the metadata flags', () => {
  const level = (groupMetadata) => {
    const inbound = toInbound(
      { key: { remoteJid: GROUP, participant: '9:3@s.whatsapp.net' }, message: { conversation: 'hi' } },
      { groupMetadata },
    );
    assert.equal(inbound.sender, '9@s.whatsapp.net'); // device suffix dropped
    return inbound.level;
  };
  assert.equal(level({ participants: [] }), 'group');
  assert.equal(level(undefined), 'group');
  assert.equal(level({ isCommunity: true }), 'community'); // a community's announcement group
  assert.equal(level({ linkedParent: 'c@g.us' }), 'community'); // a group inside a community
});

test('normalize: extended text carries mentions; ephemeral wrappers are unwrapped', () => {
  const mention = toInbound({
    key: { remoteJid: PRIVATE },
    message: {
      extendedTextMessage: { text: '@1234 ping', contextInfo: { mentionedJid: [PRIVATE] } },
    },
  });
  assert.equal(mention.text, '@1234 ping');
  assert.deepEqual(mention.mentionedJid, [PRIVATE]);

  const ephemeral = toInbound({
    key: { remoteJid: PRIVATE },
    message: { ephemeralMessage: { message: { conversation: 'hi' } } },
  });
  assert.equal(ephemeral.text, 'hi');
});

test('normalize: a media caption becomes the text', () => {
  const inbound = toInbound({
    key: { remoteJid: PRIVATE },
    message: { imageMessage: { caption: 'jarvis note add milk' } },
  });
  assert.equal(inbound.text, 'jarvis note add milk');
});

test('normalize: a document caption carries its text AND its @mentions', () => {
  const inbound = toInbound(
    { key: { remoteJid: GROUP, participant: '9@s.whatsapp.net' }, message: { documentMessage: { caption: 'jarvis ping', contextInfo: { mentionedJid: ['9@s.whatsapp.net'] } } } },
    { groupMetadata: { participants: [] } },
  );
  assert.equal(inbound.text, 'jarvis ping');
  assert.deepEqual(inbound.mentionedJid, ['9@s.whatsapp.net']); // document contextInfo is now read (was missed before)
});

test('normalize: fromMe is preserved (the app loop is what drops it)', () => {
  const inbound = toInbound({ key: { remoteJid: PRIVATE, fromMe: true }, message: { conversation: 'x' } });
  assert.equal(inbound.fromMe, true);
});

test('normalize: returns null when there is no text and no remoteJid', () => {
  assert.equal(toInbound({ key: { remoteJid: PRIVATE }, message: { reactionMessage: { text: '👍' } } }), null);
  assert.equal(toInbound({ key: {}, message: { conversation: 'hi' } }), null);
  assert.equal(toInbound({}), null);
});

test('toUserJid: accepts an id or an international number, refuses anything that cannot be one person', () => {
  assert.equal(toUserJid('40712345678@s.whatsapp.net'), '40712345678@s.whatsapp.net');
  assert.equal(toUserJid(' 5678@lid '), '5678@lid');
  assert.equal(toUserJid('+40 712 345 678'), '40712345678@s.whatsapp.net');
  assert.equal(toUserJid('0040712345678'), '40712345678@s.whatsapp.net');
  for (const junk of ['', undefined, '@Ana', 'Ana', '0712345678', '+40', '1'.repeat(16), '111-222@g.us']) {
    assert.equal(toUserJid(junk), '', String(junk));
  }
});
