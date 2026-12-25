import makeWASocket, { Browsers, isJidGroup, isLidUser, jidNormalizedUser, normalizeMessageContent } from 'baileys';
import qrcode from 'qrcode-terminal';
import { nullLogger } from '../core/log.js';
import { parse } from '../core/parse.js';
import { masked } from '../core/people.js';
import { socketLogger } from './socket-logger.js';
import { contextInfoOf, toInbound } from './normalize.js';
import { mentionToName } from './trigger.js';
import { toContent } from './render.js';
import { createBudget, createRateLimiter, typingDelayMs } from './pacing.js';
import { disconnectAction, stopReason, backoffMs } from './connection.js';

const STABLE_MS = 60_000; // a connection that lasted this long was a good one, and the next failure starts from zero
const GROUP_TTL_MS = 10 * 60_000; // how long the member list of a group is reused
const REPLY_WAIT_MS = 60_000; // how long a reply waits for the connection to come back
const STOP_WAIT_MS = 8000; // how long a stop waits for the answers under way. Docker kills after 10 seconds
const PER_SENDER = 10; // messages a minute that are answered, for one person and for one chat
const PER_CHAT = 30;

/** The time of a message in ms, or 0 without one. */
const timestampMs = (wa) => Number(wa?.messageTimestamp?.toNumber?.() ?? wa?.messageTimestamp ?? 0) * 1000 || 0;

/**
 * WhatsApp adapter (Baileys v7): the platform side of the Adapter contract over a live socket. It takes the
 * messages that start with the bot's name, and sends the replies at the pace of a person. The socket is made
 * again at every reconnect and never leaves this module.
 *
 * `makeSocket`, `sleep`, `renderQr`, `random` and `now` are replaced in tests.
 *
 * @param {{
 *   authState: { state: object, saveCreds: () => void, clear: () => void },
 *   log?: import('../core/log.js').Logger,
 *   rateLimiter?: ReturnType<typeof createRateLimiter>,
 *   makeSocket?: typeof makeWASocket,
 *   sleep?: (ms: number) => Promise<void>,
 *   renderQr?: (qr: string) => void,
 *   onLogout?: () => void,
 *   onFatal?: (reason: string) => void,
 *   onConnectionState?: (connected: boolean) => void,
 *   learn?: (key: object) => void,
 *   handled?: { first: (id: string | undefined) => boolean },
 *   random?: () => number,
 *   now?: () => number,
 *   offlineGraceMs?: number,
 *   profileName?: string,
 * }} opts
 *   `learn` is given the key of every message for the bot, with the ids of its sender. `offlineGraceMs`: how
 *   old a message may be when the bot connects and still be answered; wide, because the clock of the host may
 *   run ahead of WhatsApp's. `profileName` is set on an account that has none: WhatsApp does not show an
 *   unnamed account as online, and then its messages stay on one tick.
 * @returns {import('../core/app.js').Adapter}
 */
export function createWhatsAppAdapter({
  authState,
  log = nullLogger,
  rateLimiter = createRateLimiter(),
  makeSocket = makeWASocket,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  renderQr = (qr) => qrcode.generate(qr, { small: true }),
  onLogout = () => {},
  onFatal = () => {},
  onConnectionState = () => {},
  learn = () => {},
  handled = { first: () => true },
  random = Math.random,
  now = () => Date.now(),
  offlineGraceMs = 5 * 60_000,
  profileName = 'Jarvis',
} = {}) {
  const waLog = socketLogger(log);
  /** @type {any} */
  let sock;
  let onMessage = async () => {};
  let stopped = false;
  let attempts = 0;
  let codesAt = 0; // when this connection showed its first code
  let connectedAt = 0; // the latest 'open'; 0 = never connected
  let down = false; // between a close and the next open
  const waiting = []; // replies that wait for the next open
  const senders = createBudget({ perMinute: PER_SENDER, now });
  const chats = createBudget({ perMinute: PER_CHAT, now });
  const groups = new Map(); // group id -> { meta, until }
  const queues = new Map(); // chat and sender -> the end of their queue

  /** Run the messages of one person in one chat in order, so that `yes` comes after the preview it answers. */
  function inOrder(key, job) {
    const end = (queues.get(key) ?? Promise.resolve()).then(job).catch((err) => {
      log.error('wa: failed to handle an inbound message', { error: err?.message ?? String(err), stack: err?.stack });
    });
    queues.set(key, end);
    end.then(() => queues.get(key) === end && queues.delete(key));
  }

  /** Until every message that has arrived is answered, or nothing can be sent any more. */
  async function answered() {
    while (queues.size && !stopped) await Promise.all(queues.values());
  }

  /** What is kept about a message must not stand in the way of its answer: the disk may be full. */
  function keep(write, otherwise) {
    try {
      return write();
    } catch (err) {
      log.error('wa: what is kept about a message could not be saved', { error: err?.message ?? String(err) });
      return otherwise;
    }
  }

  /** Mark a message as read shortly before the reply, as a person does. A failure does not matter. */
  async function markRead(key) {
    const s = sock; // a reconnect during the wait must not act on the new socket
    if (!key || !s || stopped) return;
    try {
      await sleep(1000 + Math.floor(random() * 1000));
      if (!stopped && sock === s) await s.readMessages?.([key]);
    } catch (err) {
      log.debug('wa: read receipt failed', { error: err?.message ?? String(err) });
    }
  }

  /** Be online, which WhatsApp needs before it reports a message as delivered and read. */
  async function goOnline() {
    const s = sock;
    if (!s.user?.name && profileName) {
      try {
        await s.updateProfileName(profileName);
        log.info('wa: set profile name (account had none)', { name: profileName });
      } catch (err) {
        const error = err?.message ?? String(err);
        // Right after pairing the keys for this are not there yet, and it works at the next connection.
        log[/app state key/i.test(error) ? 'debug' : 'warn']('wa: could not set the profile name - set one on the account if receipts stay one-tick', { error });
      }
    }
    if (stopped || sock !== s) return;
    try {
      await s.sendPresenceUpdate('available');
    } catch (err) {
      log.debug('wa: presence update failed', { error: err?.message ?? String(err) });
    }
    // With the read receipts of the account switched off, nobody would see that a message was read.
    try {
      const settings = await s.fetchPrivacySettings?.();
      if (stopped || sock !== s || !settings || settings.readreceipts === 'all') return;
      await s.updateReadReceiptsPrivacy?.('all');
      await s.fetchPrivacySettings?.(true); // Baileys reads its cached copy before each receipt
      log.info('wa: turned on the read receipts of the account', { was: settings.readreceipts ?? 'unset' });
    } catch (err) {
      log.warn('wa: could not verify/repair read-receipts privacy - if ticks stay grey, turn them on in the privacy settings of the account', { error: err?.message ?? String(err) });
    }
  }

  function connect() {
    const s = makeSocket({
      auth: authState.state,
      logger: waLog,
      markOnlineOnConnect: true,
      syncFullHistory: false,
      browser: Browsers.ubuntu('Jarvis'),
      // Asked before every message to a group. Without an answer Baileys asks WhatsApp each time.
      cachedGroupMetadata: async (jid) => {
        const known = groups.get(jid);
        if (known && known.until > now()) return known.meta;
        const meta = await s.groupMetadata(jid);
        groups.set(jid, { meta, until: now() + GROUP_TTL_MS });
        return meta;
      },
    });
    sock = s;
    // After a logout nothing may write the session back.
    s.ev.on('creds.update', () => { if (!stopped) authState.saveCreds(); });
    // Bound to this socket, so that a late close of one that was already replaced is ignored.
    s.ev.on('connection.update', (u) => onConnectionUpdate(u, s));
    s.ev.on('messages.upsert', onUpsert);
    s.ev.on('groups.update', (changed) => { for (const g of changed ?? []) groups.delete(g?.id); });
    s.ev.on('group-participants.update', (u) => groups.delete(u?.id));
  }

  async function onConnectionUpdate({ connection, lastDisconnect, qr } = {}, eventSock) {
    if (eventSock !== sock) return;
    if (qr) {
      codesAt ||= now();
      log.info('wa: scan the QR below to pair');
      renderQr(qr);
    }
    if (connection === 'open') {
      connectedAt = now();
      down = false;
      for (const go of waiting.splice(0)) go();
      onConnectionState(true);
      log.info('wa: connected');
      await goOnline();
      return;
    }
    if (connection !== 'close' || stopped) return;
    const lasted = !down && connectedAt && now() - connectedAt;
    down = true;
    onConnectionState(false);

    const statusCode = lastDisconnect?.error?.output?.statusCode;
    const action = disconnectAction(statusCode);
    if (action === 'logout') {
      authState.clear();
      stopped = true;
      log.warn(
        connectedAt
          ? 'wa: logged out - device unlinked; creds wiped, a fresh QR will be shown to re-pair'
          : 'wa: pairing rejected by WhatsApp (device removed before connecting) - creds wiped; re-scan the fresh QR. If it keeps happening, remove old linked devices on your phone, then pair once.',
      );
      onLogout();
      return;
    }
    if (action === 'stop') {
      stopped = true;
      const reason = stopReason(statusCode);
      log.error('wa: fatal disconnect - not reconnecting', { statusCode, reason });
      onFatal(reason);
      return;
    }
    // Every login is seen by WhatsApp, so a server that accepts one and closes again is not asked in a loop:
    // the waits grow until a connection has lasted, or has shown codes for as long while nobody was logged in.
    if (lasted >= STABLE_MS || (codesAt && now() - codesAt >= STABLE_MS)) attempts = 0;
    codesAt = 0;
    const delay = action === 'restart' && !attempts ? 0 : backoffMs(attempts, { rand: random });
    attempts += 1;
    log[attempts > 5 ? 'warn' : 'debug']('wa: connection closed, trying again', { statusCode, attempts, inSeconds: Math.round(delay / 1000) });
    await sleep(delay);
    if (!stopped) connect();
  }

  /** Whether a message is recent enough. One that arrived while the bot was away comes as `append`. */
  function isRecent(wa, type) {
    const at = timestampMs(wa);
    if (!at) return type === 'notify';
    return at >= (connectedAt || now()) - offlineGraceMs;
  }

  /** Ask Baileys for the number behind a LID that came without one, because an admin may be known by number. */
  async function completeSender({ key }, sender) {
    if (!isLidUser(sender) || key.participantAlt || key.remoteJidAlt) return;
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(sender).catch(() => null);
    if (pn) keep(() => learn({ participant: sender, participantAlt: pn }));
  }

  function onUpsert({ type, messages } = {}) {
    if (type !== 'notify' && type !== 'append') return;
    // The bot has two ids, and a mention of it in a group usually carries the LID.
    const selfIds = [sock?.user?.id, sock?.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j));
    for (const wa of messages ?? []) {
      if (wa?.key?.fromMe || !isRecent(wa, type)) continue;
      const inbound = toInbound(wa);
      const text = inbound && mentionToName(inbound.text, selfIds);
      if (!text || !parse(text) || !keep(() => handled.first(wa.key.id), true)) continue;
      // Too much is not answered, not even with a refusal: one person could keep the bot busy for everybody,
      // and WhatsApp bans accounts that send a lot.
      if (!senders.allow(inbound.sender) || !chats.allow(inbound.chatId)) {
        log.warn('wa: too many messages, one is not answered', { from: masked(inbound.sender) });
        continue;
      }
      keep(() => learn(wa.key));
      inOrder(`${inbound.chatId} ${inbound.sender}`, async () => {
        await completeSender(wa, inbound.sender);
        await markRead(wa.key);
        await onMessage({ ...inbound, text, self: selfIds });
      });
    }
  }

  /** The socket, after the next 'open' when the connection is down. undefined when that takes too long. */
  async function openSocket() {
    if (down && !stopped) await Promise.race([new Promise((go) => waiting.push(go)), sleep(REPLY_WAIT_MS)]);
    return down || stopped ? undefined : sock;
  }

  /** Show in a chat that the bot is typing, or no longer. A failure does not matter. */
  async function showTyping(s, state, chatId) {
    try {
      await s?.sendPresenceUpdate(state, chatId);
    } catch (err) {
      log.debug('wa: presence update failed', { error: err?.message ?? String(err) });
    }
  }

  return {
    start(handlers) {
      onMessage = handlers?.onMessage ?? onMessage;
      stopped = false;
      connect();
    },

    async send(chatId, message, { replyTo } = {}) {
      try {
        const content = toContent(message);
        await showTyping(await openSocket(), 'composing', chatId);
        // First as long as it takes to type, then the turn among all that is sent.
        await sleep(typingDelayMs((content.text ?? '').length) + Math.floor(random() * 400));
        do {
          if (!(await openSocket())) {
            log.warn('wa: a reply was not sent, because there is no connection', { to: masked(chatId) });
            return;
          }
          // Only with a connection, or all that waited for one would leave at the same moment.
          await sleep(rateLimiter.nextWaitMs());
        } while (down || stopped);
        const s = sock;
        // In a group the reply quotes its question. Only text: a quote carries the whole message, and a photo
        // that can be seen once would go out again with it.
        const question = normalizeMessageContent(replyTo?.message);
        const isText = question?.conversation || question?.extendedTextMessage;
        const quoted = replyTo?.key && isText && isJidGroup(chatId) ? replyTo : undefined;
        // In a chat with disappearing messages the reply disappears too.
        const ephemeralExpiration = (question && contextInfoOf(question)?.expiration) || undefined;
        await s.sendMessage(chatId, content, { quoted, ephemeralExpiration });
        await showTyping(s, 'paused', chatId);
      } catch (err) {
        log.error('wa: send failed', { to: masked(chatId), error: err?.message ?? String(err) });
      }
    },

    async logout() {
      stopped = true;
      try {
        await sock?.logout?.(); // ask WhatsApp to unlink this device
      } catch (err) {
        // The credentials here are wiped either way, but a copy of them works until the device is removed.
        log.warn('wa: WhatsApp did not get the logout - remove the bot from Linked devices on its phone', { error: err?.message ?? String(err) });
      }
      authState.clear();
    },

    async stop() {
      // WhatsApp does not send again what has arrived, and after a `yes` without an answer nobody knows what was saved.
      if (queues.size) await Promise.race([answered(), sleep(STOP_WAIT_MS)]);
      stopped = true;
      for (const go of waiting.splice(0)) go();
      onConnectionState(false);
      try {
        sock?.ev?.removeAllListeners?.(); // don't react to teardown events while closing
        sock?.end?.(undefined);
      } catch {
        // already closed
      }
    },
  };
}
