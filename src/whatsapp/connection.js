import { DisconnectReason } from 'baileys';

/**
 * Map a connection-close status code to a lifecycle action. The socket is dead after any
 * close; the action says what to do next. Pure - unit-testable.
 *
 * - 401 loggedOut          -> 'logout'    (wipe creds; do not reconnect; re-pair).
 * - 515 restartRequired    -> 'restart'   (recreate the socket; the post-pairing handshake).
 * - 440 connectionReplaced -> 'stop'      (another session took over; reconnecting would fight it).
 * - 403 forbidden          -> 'stop'      (the account is blocked/banned; do not hammer it).
 * - anything else          -> 'reconnect' (after a backoff delay). This includes 500, an internal error of
 *   the server: Baileys names it badSession, but WhatsApp Web reconnects with the same credentials.
 *
 * 'restart' and 'reconnect' both recreate the socket; the first 'restart' does it at once, everything else
 * waits longer each time. 'stop' is terminal: keep the process down rather than auto-fight a
 * takeover or hammer a banned account (the unattended ban-safety call).
 *
 * @param {number | undefined} statusCode
 * @returns {'logout'|'restart'|'reconnect'|'stop'}
 */
export function disconnectAction(statusCode) {
  switch (statusCode) {
    case DisconnectReason.loggedOut:
      return 'logout';
    case DisconnectReason.restartRequired:
      return 'restart';
    case DisconnectReason.connectionReplaced:
    case DisconnectReason.forbidden:
      return 'stop';
    default:
      return 'reconnect';
  }
}

/**
 * A short, stable label for why a close is terminal ('stop') - for the operator log and the
 * exit-code decision at the composition root.
 *
 * @param {number | undefined} statusCode
 * @returns {'replaced'|'forbidden'|'stopped'}
 */
export function stopReason(statusCode) {
  switch (statusCode) {
    case DisconnectReason.connectionReplaced:
      return 'replaced';
    case DisconnectReason.forbidden:
      return 'forbidden';
    default:
      return 'stopped';
  }
}

/**
 * Exponential backoff with a cap and full jitter, for reconnect attempts.
 *
 * @param {number} attempt  0-based attempt counter.
 * @param {{ baseMs?: number, capMs?: number, rand?: () => number }} [opts]
 * @returns {number} milliseconds to wait (0 .. min(cap, base*2^attempt)).
 */
export function backoffMs(attempt, { baseMs = 1000, capMs = 5 * 60_000, rand = Math.random } = {}) {
  const ceiling = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.floor(rand() * ceiling);
}
