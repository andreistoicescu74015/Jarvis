import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWhatsAppAdapter } from '../src/whatsapp/adapter.js';
import { createHandled } from '../src/whatsapp/handled.js';
import { createStore } from '../src/store/index.js';

function fakeAuthState() {
  return { state: {}, saveCreds() {}, cleared: 0, clear() { this.cleared += 1; } };
}

/** A makeSocket stub that records every socket it builds. */
function fakeSocketFactory() {
  const make = (config) => {
    const sock = {
      config,
      ev: new EventEmitter(),
      user: { id: '1234:5@s.whatsapp.net' },
      sent: [],
      presence: [],
      read: [],
      ended: false,
      // `options` is recorded separately so the existing content assertions stay untouched.
      sentOptions: [],
      sendMessage: async (jid, content, options) => { sock.sent.push({ jid, content }); sock.sentOptions.push(options); },
      sendPresenceUpdate: async (state, jid) => { sock.presence.push({ state, jid }); },
      readMessages: async (keys) => { sock.read.push(...keys); },
      updateProfileName: async (name) => { sock.named = name; sock.user.name = name; },
      // Account privacy, as Baileys exposes it: fetch (with a force-refresh flag) + the read-receipts
      // setter. Defaults to 'all' so existing tests see no repair traffic.
      privacy: { readreceipts: 'all' },
      privacyFetches: [],
      privacyUpdates: [],
      fetchPrivacySettings: async (force = false) => { sock.privacyFetches.push(!!force); return sock.privacy; },
      updateReadReceiptsPrivacy: async (value) => { sock.privacyUpdates.push(value); sock.privacy.readreceipts = value; },
      end: () => { sock.ended = true; },
    };
    make.sockets.push(sock);
    return sock;
  };
  make.sockets = [];
  return make;
}

const opts = (over) => ({
  authState: fakeAuthState(),
  makeSocket: fakeSocketFactory(),
  sleep: async () => {},
  renderQr: () => {},
  random: () => 0,
  ...over,
});

const tick = () => new Promise((r) => setImmediate(r));
/** Until the queues of the adapter have run. */
const settle = async () => { for (let n = 0; n < 5; n++) await tick(); };

/** A logger that records warn messages, so tests can assert what surfaces vs stays quiet. */
const captureLog = () => {
  const warns = [];
  return { warns, log: { info() {}, debug() {}, warn: (m) => warns.push(m), error() {} } };
};

test('adapter: exposes the Adapter contract', () => {
  const a = createWhatsAppAdapter(opts());
  assert.equal(typeof a.start, 'function');
  assert.equal(typeof a.send, 'function');
  assert.equal(typeof a.stop, 'function');
});

test('adapter: does not ask WhatsApp for the whole message history', () => {
  const makeSocket = fakeSocketFactory();
  createWhatsAppAdapter(opts({ makeSocket })).start({ onMessage: async () => {} });
  assert.equal(makeSocket.sockets[0].config.syncFullHistory, false);
});

test('adapter: learns the ids of those who call the bot, and of nobody else', async () => {
  const makeSocket = fakeSocketFactory();
  const learned = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, learn: (key) => learned.push(key.participant) }));
  a.start({ onMessage: async () => {} });
  makeSocket.sockets[0].signalRepository = { lidMapping: { getPNForLID: async (lid) => (lid === '3@lid' ? '40700000003@s.whatsapp.net' : null) } };
  const from = (participant, text, over = {}) => ({ key: { remoteJid: 'G@g.us', participant, id: participant, ...over }, message: { conversation: text } });
  makeSocket.sockets[0].ev.emit('messages.upsert', { type: 'notify', messages: [from('1@lid', 'good morning'), from('2@lid', 'jarvis ping', { participantAlt: '40700000002@s.whatsapp.net' }), from('3@lid', 'jarvis ping')] });
  await settle();
  assert.deepEqual(learned, ['2@lid', '3@lid', '3@lid']); // the last one again, with the number Baileys knows
});

test('adapter: only a message that starts with the name of the bot reaches onMessage', async () => {
  const makeSocket = fakeSocketFactory();
  const received = [];
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async (m) => { received.push(m); } });

  makeSocket.sockets[0].ev.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { remoteJid: '9@s.whatsapp.net', fromMe: false }, message: { conversation: 'jarvis ping' } },
      { key: { remoteJid: '9@s.whatsapp.net', fromMe: true }, message: { conversation: 'jarvis ping' } }, // fromMe -> dropped
      { key: { remoteJid: 'G@g.us', participant: '9@s.whatsapp.net' }, message: { conversation: 'hello' } },
      { key: { remoteJid: '9@s.whatsapp.net' }, message: { conversation: 'ping' } }, // a private chat needs the name too
      {
        key: { remoteJid: 'G@g.us', participant: '9@s.whatsapp.net' }, // about the bot, not for it
        message: { extendedTextMessage: { text: 'ask @1234', contextInfo: { mentionedJid: ['1234@s.whatsapp.net'] } } },
      },
      {
        key: { remoteJid: '9@s.whatsapp.net' },
        message: { extendedTextMessage: { text: '@1234 ping', contextInfo: { mentionedJid: ['1234@s.whatsapp.net'] } } },
      },
    ],
  });
  await tick();

  assert.deepEqual(received.map((m) => m.text), ['jarvis ping', 'jarvis ping']); // the mention became the prefix
});

test('adapter: a message sent during a short interruption is answered, an old one is not', async () => {
  const clock = 10_000_000;
  const makeSocket = fakeSocketFactory();
  const received = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, now: () => clock }));
  a.start({ onMessage: async (m) => { received.push(m.chatId); } });
  const { ev } = makeSocket.sockets[0];
  ev.emit('connection.update', { connection: 'open' });
  const at = (chat, seconds) => ({ key: { remoteJid: `${chat}@s.whatsapp.net`, id: chat }, messageTimestamp: seconds, message: { conversation: 'jarvis ping' } });
  ev.emit('messages.upsert', { type: 'append', messages: [at('1', clock / 1000 - 20), at('2', clock / 1000 - 3600), at('3', undefined)] });
  ev.emit('messages.upsert', { type: 'other', messages: [at('4', clock / 1000)] });
  await settle();
  assert.deepEqual(received, ['1@s.whatsapp.net']);
});

test('adapter: a message that is delivered again is handled once, also after a restart', async () => {
  const store = createStore();
  const received = [];
  const dup = { key: { remoteJid: '9@s.whatsapp.net', id: 'dup1' }, messageTimestamp: 1_000, message: { conversation: 'jarvis undo' } };
  for (const type of ['notify', 'append']) { // the second time from a new process, as something that waited
    const makeSocket = fakeSocketFactory();
    const a = createWhatsAppAdapter(opts({ makeSocket, now: () => 1_000_000, handled: createHandled(store.scoped('handled'), { now: () => 1_000_000 }) }));
    a.start({ onMessage: async (m) => { received.push(m.text); } });
    makeSocket.sockets[0].ev.emit('messages.upsert', { type, messages: [dup] });
    makeSocket.sockets[0].ev.emit('messages.upsert', { type, messages: [dup] });
    await settle();
  }
  assert.deepEqual(received, ['jarvis undo']);
  createHandled(store.scoped('handled'), { now: () => 9_000_000 }).first('later'); // old ones are forgotten
  assert.deepEqual(store.scoped('handled').list().map((e) => e.key), ['later']);
  store.close();
});

test('adapter: send renders content and brackets it with presence updates', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });

  await a.send('9@s.whatsapp.net', 'pong');
  assert.deepEqual(makeSocket.sockets[0].sent, [{ jid: '9@s.whatsapp.net', content: { text: 'pong', linkPreview: null } }]);
  assert.deepEqual(makeSocket.sockets[0].presence.map((p) => p.state), ['composing', 'paused']);
});

test('adapter: a reply that cannot go out is logged or dropped, never thrown', async () => {
  const makeSocket = fakeSocketFactory();
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (m) => errors.push(m) };
  const a = createWhatsAppAdapter(opts({ makeSocket, log }));
  a.start({ onMessage: async () => {} });
  makeSocket.sockets[0].sendMessage = async () => { throw new Error('offline'); };
  await a.send('9@s.whatsapp.net', 'hi');
  assert.deepEqual(errors, ['wa: send failed']);
  await a.stop();
  await a.send('9@s.whatsapp.net', 'hi');
  assert.equal(errors.length, 1);
});

test('adapter: 515 restartRequired recreates the socket; 401 loggedOut wipes and stops', async () => {
  const makeSocket = fakeSocketFactory();
  const authState = fakeAuthState();
  const a = createWhatsAppAdapter(opts({ makeSocket, authState }));
  a.start({ onMessage: async () => {} });
  assert.equal(makeSocket.sockets.length, 1);

  makeSocket.sockets[0].ev.emit('connection.update', {
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 515 } } },
  });
  await tick();
  assert.equal(makeSocket.sockets.length, 2); // new socket

  makeSocket.sockets[1].ev.emit('connection.update', {
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 401 } } },
  });
  await tick();
  assert.equal(makeSocket.sockets.length, 2); // no reconnect after logout
  assert.equal(authState.cleared, 1); // creds wiped
});

test('adapter: a logout before ever connecting reads as a rejected pairing, not a device unlink', async () => {
  const makeSocket = fakeSocketFactory();
  const { log, warns } = captureLog();
  createWhatsAppAdapter(opts({ makeSocket, log })).start({ onMessage: async () => {} });
  // 401 with no prior 'open' = WhatsApp rejecting the just-paired session (companion-pairing flakiness)
  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  await tick();
  assert.ok(warns.some((m) => /pairing rejected/i.test(m)));
  assert.ok(!warns.some((m) => /device unlinked/i.test(m)));
});

test('adapter: a logout after a working connection reads as a device unlink', async () => {
  const makeSocket = fakeSocketFactory();
  const { log, warns } = captureLog();
  createWhatsAppAdapter(opts({ makeSocket, log })).start({ onMessage: async () => {} });
  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'open' }); // connected at least once
  await tick();
  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  await tick();
  assert.ok(warns.some((m) => /device unlinked/i.test(m)));
  assert.ok(!warns.some((m) => /pairing rejected/i.test(m)));
});

test('adapter: a routine reconnect close (428) stays out of the warn log', async () => {
  const makeSocket = fakeSocketFactory();
  const { log, warns } = captureLog();
  createWhatsAppAdapter(opts({ makeSocket, log })).start({ onMessage: async () => {} });
  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  await tick();
  assert.ok(!warns.some((m) => /connection closed/.test(m))); // routine churn is debug, not warn
});

test('adapter: tries again without end, waiting longer until a connection has lasted', async () => {
  const makeSocket = fakeSocketFactory();
  const clock = { now: 1_000_000 };
  const waits = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, random: () => 1, now: () => clock.now, sleep: async (ms) => { waits.push(ms); } }));
  a.start({ onMessage: async () => {} });
  const close = async () => {
    makeSocket.sockets.at(-1).ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 503 } } } });
    await settle();
  };
  const open = async (lasts) => {
    makeSocket.sockets.at(-1).ev.emit('connection.update', { connection: 'open' });
    await settle();
    clock.now += lasts;
  };
  for (let n = 0; n < 12; n++) await close();
  assert.deepEqual(waits.slice(0, 4), [1000, 2000, 4000, 8000]);
  assert.equal(waits.at(-1), 5 * 60_000);
  assert.equal(makeSocket.sockets.length, 13);
  await open(700); // accepted and closed again at once: that is no reason to hurry
  await close();
  assert.equal(waits.at(-1), 5 * 60_000);
  await open(61_000);
  await close();
  assert.equal(waits.at(-1), 1000);
});

test('adapter: until somebody pairs, new codes follow without a longer wait, and a scan is followed at once', async () => {
  const makeSocket = fakeSocketFactory();
  const clock = { now: 1_000_000 };
  const waits = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, random: () => 1, now: () => clock.now, sleep: async (ms) => { waits.push(ms); } }));
  a.start({ onMessage: async () => {} });
  const update = async (u) => { makeSocket.sockets.at(-1).ev.emit('connection.update', u); await settle(); };
  const close = (statusCode) => update({ connection: 'close', lastDisconnect: { error: { output: { statusCode } } } });
  for (let n = 0; n < 8; n++) {
    await update({ qr: 'code' });
    clock.now += 160_000;
    await close(408); // no more codes on this connection
  }
  await update({ qr: 'code' });
  clock.now += 60_000;
  await close(515); // somebody has scanned it
  assert.deepEqual(waits, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 0]);
  // A connection that closes right after its code is not asked in a loop.
  for (let n = 0; n < 4; n++) {
    await update({ qr: 'code' });
    clock.now += 5000;
    await close(503);
  }
  assert.deepEqual(waits.slice(9), [2000, 4000, 8000, 16_000]);
});

test('adapter: a fatal close (replaced/forbidden) stops without reconnecting', async () => {
  for (const [code, reason] of [[440, 'replaced'], [403, 'forbidden']]) {
    const makeSocket = fakeSocketFactory();
    const fatals = [];
    const a = createWhatsAppAdapter(opts({ makeSocket, onFatal: (r) => fatals.push(r) }));
    a.start({ onMessage: async () => {} });
    makeSocket.sockets[0].ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: code } } },
    });
    await tick();
    assert.equal(makeSocket.sockets.length, 1, `code ${code}: no reconnect`);
    assert.deepEqual(fatals, [reason], `code ${code}: onFatal(${reason})`);
  }
});

test('adapter: reports connection state for the liveness heartbeat (true on open, false on close)', async () => {
  const makeSocket = fakeSocketFactory();
  const states = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, onConnectionState: (c) => states.push(c) }));
  a.start({ onMessage: async () => {} });
  const sock = makeSocket.sockets[0];

  sock.ev.emit('connection.update', { connection: 'open' });
  await tick();
  sock.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  await tick();
  assert.deepEqual(states, [true, false]);
});

test('adapter: a close from a socket a reconnect already replaced is ignored (no double-connect)', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });

  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  await tick();
  assert.equal(makeSocket.sockets.length, 2); // reconnected to a fresh socket

  // the now-stale socket[0] fires a late close - it must NOT spawn a third socket
  makeSocket.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  await tick();
  assert.equal(makeSocket.sockets.length, 2);
});

test('adapter: read-before-reply marks only addressed, non-self messages seen', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });

  makeSocket.sockets[0].ev.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { remoteJid: '9@s.whatsapp.net', id: 'm1', fromMe: false }, message: { conversation: 'jarvis ping' } }, // addressed
      { key: { remoteJid: '9@s.whatsapp.net', id: 'm2', fromMe: true }, message: { conversation: 'jarvis ping' } }, // fromMe -> skip
      { key: { remoteJid: 'G@g.us', participant: '9@s.whatsapp.net', id: 'm3' }, message: { conversation: 'hello' } }, // not addressed -> skip
    ],
  });
  await tick();

  assert.deepEqual(makeSocket.sockets[0].read.map((k) => k.id), ['m1']);
});

test('adapter: on connect, names an unnamed account then goes online (so receipts activate)', async () => {
  const makeSocket = fakeSocketFactory();
  createWhatsAppAdapter(opts({ makeSocket, humanize: { profileName: 'Jarvis' } })).start({ onMessage: async () => {} });
  const sock = makeSocket.sockets[0];
  sock.ev.emit('connection.update', { connection: 'open' });
  await tick();
  assert.equal(sock.named, 'Jarvis'); // account had no name -> set it (else WhatsApp ignores presence)
  assert.ok(sock.presence.some((p) => p.state === 'available')); // then broadcast online
});

test('adapter: leaves an existing profile name untouched, still goes online', async () => {
  const makeSocket = fakeSocketFactory();
  createWhatsAppAdapter(opts({ makeSocket, humanize: { profileName: 'Jarvis' } })).start({ onMessage: async () => {} });
  const sock = makeSocket.sockets[0];
  sock.user.name = 'Existing';
  sock.ev.emit('connection.update', { connection: 'open' });
  await tick();
  assert.equal(sock.named, undefined); // not renamed
  assert.ok(sock.presence.some((p) => p.state === 'available'));
});

test('adapter: a failing profile-name update still goes online (app-state not synced after pairing)', async () => {
  const makeSocket = fakeSocketFactory();
  createWhatsAppAdapter(opts({ makeSocket, humanize: { profileName: 'Jarvis' } })).start({ onMessage: async () => {} });
  const sock = makeSocket.sockets[0];
  sock.updateProfileName = async () => { throw new Error('App state key not present!'); };
  sock.ev.emit('connection.update', { connection: 'open' });
  await tick();
  // The name failure is isolated: the bot must still broadcast 'available' so receipts can activate.
  assert.ok(sock.presence.some((p) => p.state === 'available'));
});

test('adapter: the expected fresh-pairing profile-name failure stays out of the warn log', async () => {
  const makeSocket = fakeSocketFactory();
  const { log, warns } = captureLog();
  createWhatsAppAdapter(opts({ makeSocket, log, humanize: { profileName: 'Jarvis' } })).start({ onMessage: async () => {} });
  const sock = makeSocket.sockets[0];
  sock.updateProfileName = async () => { throw new Error('App state key not present!'); };
  sock.ev.emit('connection.update', { connection: 'open' });
  await tick();
  assert.ok(!warns.some((m) => /profile name/.test(m))); // the app-state-key case is debug, not warn
});

test('adapter: repairs the account read-receipts privacy on connect (blue ticks reach senders)', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });
  const s = makeSocket.sockets[0];
  s.privacy.readreceipts = 'none'; // the account was paired with read receipts OFF
  s.ev.emit('connection.update', { connection: 'open' });
  await tick();
  await tick();
  assert.deepEqual(s.privacyUpdates, ['all']); // repaired...
  assert.equal(s.privacyFetches.at(-1), true); // ...and Baileys' privacy cache force-refreshed,
  // otherwise readMessages would keep sending 'read-self' from the stale cache until a reconnect
});

test('adapter: leaves the privacy setting alone when it is already "all"', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });
  const s = makeSocket.sockets[0];
  s.ev.emit('connection.update', { connection: 'open' });
  await tick();
  await tick();
  assert.deepEqual(s.privacyUpdates, []); // nothing to repair
});

test('adapter: a privacy check failure only warns - the connect flow is not disturbed', async () => {
  const makeSocket = fakeSocketFactory();
  const { warns, log } = captureLog();
  const a = createWhatsAppAdapter(opts({ makeSocket, log }));
  a.start({ onMessage: async () => {} });
  const s = makeSocket.sockets[0];
  s.fetchPrivacySettings = async () => { throw new Error('iq timeout'); };
  s.ev.emit('connection.update', { connection: 'open' });
  await tick();
  await tick();
  assert.equal(warns.length, 1); // surfaced with guidance...
  assert.match(warns[0], /read-receipts privacy/i);
  assert.ok(s.presence.some((p) => p.state === 'available')); // ...and the connect flow completed
});

test('adapter: a reply in a GROUP is threaded onto the message that asked for it', async () => {
  // A reply that arrives as its own message in a busy group belongs to nobody; WhatsApp's quote is
  // what ties it back to the question.
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });

  const inbound = { key: { remoteJid: 'G@g.us', id: 'ABC', participant: '111@lid' }, message: { conversation: 'jarvis ping' } };
  await a.send('G@g.us', 'pong', { replyTo: inbound });
  assert.deepEqual(makeSocket.sockets[0].sentOptions[0], { quoted: inbound, ephemeralExpiration: undefined });
});

test('adapter: a reply in a one-to-one chat is not quoted (the conversation is the context)', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });

  const inbound = { key: { remoteJid: '9@s.whatsapp.net', id: 'ABC' }, message: { conversation: 'jarvis ping' } };
  await a.send('9@s.whatsapp.net', 'pong', { replyTo: inbound });
  assert.equal(makeSocket.sockets[0].sentOptions[0].quoted, undefined);
});

test('adapter: only a text is quoted, and a reply disappears when its question does', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });
  const key = { remoteJid: 'G@g.us', id: 'ABC' };
  await a.send('G@g.us', 'x', { replyTo: 'not a message' });
  await a.send('G@g.us', 'x', { replyTo: { key, message: { imageMessage: { caption: 'jarvis ping', viewOnce: true } } } });
  await a.send('9@s.whatsapp.net', 'x', { replyTo: { key, message: { extendedTextMessage: { text: 'jarvis ping', contextInfo: { expiration: 86_400 } } } } });
  assert.deepEqual(makeSocket.sockets[0].sentOptions, [{ quoted: undefined, ephemeralExpiration: undefined }, { quoted: undefined, ephemeralExpiration: undefined }, { quoted: undefined, ephemeralExpiration: 86_400 }]);
});

test('adapter: one person cannot use up the answers of everybody else', async () => {
  const makeSocket = fakeSocketFactory();
  const clock = { now: 1_000_000 };
  const received = [];
  const a = createWhatsAppAdapter(opts({ makeSocket, now: () => clock.now }));
  a.start({ onMessage: async (m) => { received.push(m.sender); } });
  const flood = (participant, count) => Array.from({ length: count }, (_, n) => ({ key: { remoteJid: 'G@g.us', participant, id: `${participant}${clock.now}-${n}` }, message: { conversation: 'jarvis ping' } }));
  const send = async (messages) => { makeSocket.sockets[0].ev.emit('messages.upsert', { type: 'notify', messages }); await settle(); };
  await send([...flood('1@lid', 300), ...flood('2@lid', 1)]);
  assert.equal(received.filter((s) => s === '1@lid').length, 10);
  assert.equal(received.filter((s) => s === '2@lid').length, 1);
  assert.equal(makeSocket.sockets[0].read.length, 11); // the others are not even marked as read
  clock.now += 61_000;
  await send(flood('1@lid', 1));
  assert.equal(received.length, 12);
  clock.now += 61_000;
  await send(['1@lid', '2@lid', '3@lid', '4@lid'].flatMap((who) => flood(who, 8)));
  assert.equal(received.length, 12 + 30); // and one chat gets no more than that in a minute
});

test('adapter: the messages of one person are handled one after the other', async () => {
  const makeSocket = fakeSocketFactory();
  const order = [];
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async (m) => { order.push(`start ${m.text}`); await settle(); order.push(`end ${m.text}`); } });
  for (const [n, text] of ['jarvis one', 'jarvis two'].entries()) makeSocket.sockets[0].ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '9@s.whatsapp.net', id: String(n) }, message: { conversation: text } }] });
  for (let n = 0; n < 4; n++) await settle();
  assert.deepEqual(order, ['start jarvis one', 'end jarvis one', 'start jarvis two', 'end jarvis two']);
});

test('adapter: a reply that meets a reconnect goes out on the new connection', async () => {
  const makeSocket = fakeSocketFactory();
  const { warns, log } = captureLog();
  let giveUp;
  const a = createWhatsAppAdapter(opts({ makeSocket, log, sleep: (ms) => (ms === 60_000 ? new Promise((r) => { giveUp = r; }) : Promise.resolve()) }));
  a.start({ onMessage: async () => {} });
  const close = () => makeSocket.sockets.at(-1).ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  close();
  await settle();
  const sending = a.send('9@s.whatsapp.net', 'saved');
  await settle();
  makeSocket.sockets.at(-1).ev.emit('connection.update', { connection: 'open' });
  await sending;
  assert.deepEqual(makeSocket.sockets.map((s) => s.sent.length), [0, 1]);

  close();
  await settle();
  const lost = a.send('40700000123@s.whatsapp.net', 'x');
  await settle();
  giveUp(); // nobody came back within a minute
  await settle();
  giveUp();
  await lost;
  assert.match(warns.at(-1), /a reply was not sent/);
});

test('adapter: the members of a group are asked for once, until they change', async () => {
  const makeSocket = fakeSocketFactory();
  const a = createWhatsAppAdapter(opts({ makeSocket }));
  a.start({ onMessage: async () => {} });
  const [s] = makeSocket.sockets;
  let asked = 0;
  s.groupMetadata = async () => ({ participants: [], n: ++asked });
  const members = () => s.config.cachedGroupMetadata('G@g.us');
  await members();
  assert.equal((await members()).n, 1);
  s.ev.emit('group-participants.update', { id: 'G@g.us' });
  assert.equal((await members()).n, 2);
  s.ev.emit('groups.update', [{ id: 'G@g.us' }]);
  assert.equal((await members()).n, 3);
});
