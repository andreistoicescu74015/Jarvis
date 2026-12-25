import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createApp } from './core/app.js';
import { createRegistry } from './core/registry.js';
import { createDispatcher } from './core/dispatch.js';
import { createLogger } from './core/log.js';
import { createStore } from './store/index.js';
import { createDailyCopy } from './store/daily-copy.js';
import { createSqliteAuthState } from './whatsapp/auth-store.js';
import { createWhatsAppAdapter } from './whatsapp/adapter.js';
import { createHandled } from './whatsapp/handled.js';
import { toUserJid } from './whatsapp/identity.js';
import { createIdentityStore } from './whatsapp/identity-store.js';
import { socketLogger } from './whatsapp/socket-logger.js';
import { commands } from './commands/index.js';
import { copilotFromEnv } from './ai/copilot.js';
import { ownerFromEnv, wipeKeepingRoles } from './core/admins.js';
import { HEALTH_FILE } from './health.js';

/**
 * Composition root for the live WhatsApp bot. Mirrors `cli.js`, but wires the
 * Baileys adapter instead of the CLI one. App data and auth state live in
 * separate sqlite files so credentials stay isolated. Run with `npm start`.
 */
// `||` and not `??`: a setting left empty in `.env` means its default. An empty database path would open a
// temporary database, lost at the next restart.
const log = createLogger({ level: process.env.LOG_LEVEL || 'info' });
const registry = createRegistry(commands);
const dbPath = process.env.JARVIS_DB || 'data/jarvis.db';
const store = createStore({ path: dbPath });
const authDb = createStore({ path: process.env.JARVIS_AUTH_DB || 'data/wa-auth.db' });
const identity = createIdentityStore(store);
// Liveness heartbeat for the container HEALTHCHECK (src/health-check.js reads this file): while
// connected to WhatsApp we stamp the current time here on a short interval, so a stale heartbeat
// (process wedged, or disconnected too long) reports the container unhealthy.
let connected = false;
// The one of the last run would make a bot that never connects look healthy, and update.sh would keep it.
rmSync(HEALTH_FILE, { force: true });
const writeHeartbeat = () => {
  try {
    writeFileSync(HEALTH_FILE, String(Date.now()));
  } catch (err) {
    log.debug('heartbeat write failed', { error: err?.message ?? String(err) });
  }
};

const adapter = createWhatsAppAdapter({
  authState: createSqliteAuthState(authDb, { logger: socketLogger(log) }),
  log,
  learn: identity.learn,
  handled: createHandled(store.scoped('handled')),
  profileName: process.env.JARVIS_PROFILE_NAME ?? 'Jarvis',
  // On logout the creds are wiped; exit non-zero so a supervisor restarts us and
  // shows a fresh QR. In dev (no supervisor) it simply stops - rerun `npm start`.
  onLogout: () => quit(1),
  // Another client took the session over, or the account was refused. Starting again would fight it, so the
  // process ends with 0 and stays down.
  onFatal: () => quit(0, true),
  // Track connection liveness for the heartbeat: stamp it immediately on connect, and the interval
  // below keeps it fresh while connected (so a disconnect lets it go stale -> unhealthy).
  onConnectionState: (isConnected) => {
    connected = isConnected;
    if (isConnected) writeHeartbeat();
  },
});

// What the owner can do to the bot itself. Each one runs after its reply is sent (see createApp). A process
// supervisor is what brings Jarvis back after a non-zero exit. None of them returns the promise of quit(), which waits
// until the messages under way are done: the one that asked for the stop is among them, and would wait for itself.
const lifecycle = {
  shutdown: () => { log.warn('the owner requested shutdown'); quit(0, true); },
  restart: () => { log.warn('the owner requested restart'); quit(1, true); },
  logout: async () => {
    log.warn('the owner requested logout');
    // On a full disk the session cannot be deleted. The device is unlinked all the same, so the process still has to end. The
    // error is logged here, because the process ends before the adapter could log it.
    try { await adapter.logout(); } catch (err) { log.error('the session could not be deleted', { error: err?.message ?? String(err) }); }
    quit(1, true);
  },
  // The session, the owner and the admins survive: without an owner, the first stranger to send
  // `admin claim` after the restart would take Jarvis over.
  wipe: () => { log.warn('the owner requested a full data wipe'); wipeKeepingRoles(store); quit(1, true); },
};

const copilot = copilotFromEnv(process.env, log);
const copies = createDailyCopy({ store, dir: join(dirname(dbPath), 'backups'), log });
// match is LID-aware so an owner or admin set by phone number matches a LID sender.
const handle = createDispatcher(registry, {
    ask: copilot?.ask,
    server: { lastCopy: copies.last, credits: copilot?.credits },
    ...ownerFromEnv(process.env, { normalize: toUserJid, log }),
    store,
    log,
    match: identity.same,
    accountOf: identity.accountOf,
    lifecycle,
    // Canonicalize a named person for the admin list: a JID (e.g. from an @mention) is resolved toward
    // its phone form; a phone number becomes a phone JID; anything else is '' and the command refuses
    // it. Matching then bridges LID <-> phone, so a person named one way matches a sender on the other.
    resolveUser: (token) => identity.resolve(toUserJid(token)),
  });
const app = createApp(adapter, { handle });

// Keep the liveness heartbeat fresh while connected (unref'd so it never holds the process open).
const heartbeat = setInterval(() => { if (connected) writeHeartbeat(); }, 20_000);
heartbeat.unref();

let closing = false;
let exitCode = 0;
/**
 * @param {number} code
 * @param {boolean} [isLastWord]  Whether this code takes the place of the one before it while the stop waits for the
 *   messages under way: the owner has read the reply to the last command, and a session that somebody else took over
 *   has to stay down. An error or a signal then changes nothing.
 */
const quit = async (code = 0, isLastWord = false) => {
  if (!closing || isLastWord) exitCode = code;
  if (closing) return;
  closing = true;
  log.info('Jarvis shutting down...');
  clearInterval(heartbeat);
  // process.exit() is in `finally` so it ALWAYS runs: a throw from stop()/close() (e.g. a double
  // close) must not escape as a rejection - that would re-enter quit(), hit the `closing` guard, and
  // leave the process wedged (no exit, no restart). Each close is guarded so a late write can't abort it.
  try {
    await adapter.stop();
  } catch (err) {
    log.error('error during shutdown', { error: err?.message ?? String(err) });
  } finally {
    try { store.close(); } catch (err) { log.error('store close failed', { error: err?.message ?? String(err) }); }
    try { authDb.close(); } catch (err) { log.error('auth db close failed', { error: err?.message ?? String(err) }); }
    process.exit(exitCode);
  }
};
process.on('SIGINT', () => quit(0));
process.on('SIGTERM', () => quit(0));
// Never let an unexpected throw/rejection leave a half-dead process: log it and exit non-zero so the
// supervisor restarts a clean one (better than limping on in an unknown state).
process.on('uncaughtException', (err) => { log.error('uncaught exception', { error: err?.message ?? String(err), stack: err?.stack }); quit(1); });
process.on('unhandledRejection', (reason) => { log.error('unhandled rejection', { error: reason?.message ?? String(reason), stack: reason?.stack }); quit(1); });

copies.start();

log.info('Jarvis starting on WhatsApp - scan the QR on first run to pair.');
await app.start();
