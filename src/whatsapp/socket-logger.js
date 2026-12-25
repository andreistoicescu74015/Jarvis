import { nullLogger } from '../core/log.js';
import { masked } from '../core/people.js';

// Right after a FRESH pairing, Baileys does not have the account's app-state keys yet. It logs "app-state
// page failed" for each collection, with an error marked `isMissingKey`, and syncs again when a key
// arrives. It also ignores an online presence while the account is still unnamed. None of this stops a
// COMMAND bot: inbound messages arrive over a separate channel (messages.upsert), and sending works. So these known-harmless, alarming-looking warnings are demoted to
// debug instead of surfacing as warnings; a genuinely new warning still comes through untouched.
// The texts are those of Baileys 7.2.4: check them again at an update.
const harmlessWarn = (o, msg) =>
  (msg === 'app-state page failed' && o?.err?.data?.isMissingKey === true) ||
  /ignoring presence update/i.test(msg); // presence ignored while the account has no profile name
// Baileys logs a generic "stream errored out" at ERROR level whenever the server closes the stream with an
// error - including the normal 515 post-pairing restart. The meaningful outcome (515 restart / 401 logout /
// a fatal disconnect) is categorized and logged by the adapter's connection.update handler, so this generic
// line is redundant churn; demote it to debug so the operator log shows only the real, categorized outcome.
const HARMLESS_ERROR = [
  /stream errored out/i,
];

/**
 * A minimal pino-compatible logger (Baileys' `ILogger`) backed by our own logger,
 * so we add no logging dependency. Baileys logs very verbosely; we forward only
 * `warn`/`error`/`fatal` to `log` and drop the rest (harmless app-state-sync warnings
 * and the redundant "stream errored out" error are demoted to `debug`). `child()`
 * returns self and `level` is a plain settable
 * property. It never throws.
 *
 * @param {import('../core/log.js').Logger} [log]
 * @param {string} [level]
 * @returns {any}
 */
export function socketLogger(log = nullLogger, level = 'warn') {
  const text = (o, m) => masked(typeof o === 'string' ? o : m); // some warnings have the phone number of a person in them
  // Why it happened. Only the first line of the error: the fields beside it can hold a whole message of a person.
  const reason = (o) => {
    const err = o?.err ?? o?.error ?? o?.trace;
    const [error] = masked(err?.message ?? err).split('\n');
    return error ? { error } : undefined;
  };
  const self = {
    level,
    trace() {},
    debug() {},
    info() {},
    warn: (o, m) => {
      const msg = text(o, m);
      if (harmlessWarn(o, msg)) log.debug(`wa: ${msg}`);
      else log.warn(`wa: ${msg}`, reason(o));
    },
    error: (o, m) => {
      const msg = text(o, m);
      if (HARMLESS_ERROR.some((re) => re.test(msg))) log.debug(`wa: ${msg}`);
      else log.error(`wa: ${msg}`, reason(o));
    },
    fatal: (o, m) => log.error(`wa: ${text(o, m)}`, reason(o)),
    child: () => self,
  };
  return self;
}
