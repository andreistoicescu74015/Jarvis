import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWhatsAppAdapter } from '../src/whatsapp/adapter.js';

const tick = () => new Promise((r) => setImmediate(r));
const fakeAuthState = () => ({ state: {}, saveCreds() {}, cleared: 0, clear() { this.cleared += 1; } });

/** makeSocket stub. */
function fakeSocketFactory() {
  const make = () => {
    const sock = {
      ev: new EventEmitter(),
      user: { id: '1234:5@s.whatsapp.net' },
      sent: [],
      sendMessage: async () => {},
      sendPresenceUpdate: async () => {},
      end: () => {},
    };
    make.sockets.push(sock);
    return sock;
  };
  make.sockets = [];
  return make;
}

const base = (over) => ({
  authState: fakeAuthState(),
  makeSocket: fakeSocketFactory(),
  sleep: async () => {},
  renderQr: () => {},
  random: () => 0,
  ...over,
});

test('hardening: the offline backlog is skipped; fresh and timestamp-less messages pass', async () => {
  const clock = 10_000_000;
  const makeSocket = fakeSocketFactory();
  const received = [];
  const a = createWhatsAppAdapter(base({ makeSocket, now: () => clock }));
  a.start({ onMessage: async (m) => received.push(m) });
  const sock = makeSocket.sockets[0];
  sock.ev.emit('connection.update', { connection: 'open' }); // connectedAt = 10_000_000ms

  const sec = Math.floor(clock / 1000);
  sock.ev.emit('messages.upsert', {
    type: 'notify',
    messages: [
      { key: { remoteJid: 'A@s.whatsapp.net' }, messageTimestamp: sec - 3600, message: { conversation: 'jarvis ping' } }, // backlog -> skip
      { key: { remoteJid: 'B@s.whatsapp.net' }, messageTimestamp: sec, message: { conversation: 'jarvis ping' } }, // fresh -> pass
      { key: { remoteJid: 'C@s.whatsapp.net' }, message: { conversation: 'jarvis ping' } }, // no timestamp -> pass
    ],
  });
  await tick();

  assert.deepEqual(received.map((m) => m.chatId), ['B@s.whatsapp.net', 'C@s.whatsapp.net']);
});

test('hardening: a wide backlog grace tolerates host-clock skew - a fresh message is not dropped', async () => {
  const clock = 10_000_000; // local connect time (the host clock)
  const makeSocket = fakeSocketFactory();
  const received = [];
  const a = createWhatsAppAdapter(base({ makeSocket, now: () => clock })); // default grace = 5 min
  a.start({ onMessage: async (m) => received.push(m) });
  const sock = makeSocket.sockets[0];
  sock.ev.emit('connection.update', { connection: 'open' }); // connectedAt = clock

  // The host clock runs 2 minutes AHEAD of WhatsApp's server time, so a brand-new message carries a
  // server timestamp 2 min "behind" our local connectedAt. The old 15s grace dropped it as backlog; the
  // wide default (5 min) must let it through - we never silently ignore a fresh command over clock skew.
  const skewedFreshSec = Math.floor((clock - 120_000) / 1000);
  sock.ev.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { remoteJid: 'A@s.whatsapp.net' }, messageTimestamp: skewedFreshSec, message: { conversation: 'jarvis ping' } }],
  });
  await tick();

  assert.deepEqual(received.map((m) => m.chatId), ['A@s.whatsapp.net']); // passed despite the 2-min skew
});

test('hardening: logout wipes creds and signals a clean exit (no reconnect)', async () => {
  const makeSocket = fakeSocketFactory();
  const authState = fakeAuthState();
  let logoutCalls = 0;
  const a = createWhatsAppAdapter(base({ makeSocket, authState, onLogout: () => { logoutCalls += 1; } }));
  a.start({ onMessage: async () => {} });

  makeSocket.sockets[0].ev.emit('connection.update', {
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 401 } } },
  });
  await tick();

  assert.equal(authState.cleared, 1);
  assert.equal(logoutCalls, 1);
  assert.equal(makeSocket.sockets.length, 1); // did not reconnect
});
