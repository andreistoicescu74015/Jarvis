/**
 * A small logger: one line for each message, at or above a level, to stderr, so that it never mixes with the
 * answers of the CLI on stdout.
 *
 * @typedef {(message: string, fields?: Record<string, unknown>) => void} LogFn
 * @typedef {Object} Logger
 * @property {LogFn} debug
 * @property {LogFn} info
 * @property {LogFn} warn
 * @property {LogFn} error
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

/**
 * Build a logger. Messages below `level` are dropped. Each line is
 * `<local time> [<level>] <message> {<fields>}`.
 *
 * @param {{ level?: keyof typeof LEVELS, sink?: (line: string) => void }} [opts]
 * @returns {Logger}
 */
export function createLogger({ level = 'info', sink } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const write = sink ?? ((line) => process.stderr.write(`${line}\n`));

  const at = (name) => (message, fields) => {
    if (LEVELS[name] < threshold) return;
    // Swedish writes a date and time as `2026-12-19 00:16:02`, in the time zone of the process (TZ).
    const head = `${new Date().toLocaleString('sv-SE')} [${name}] ${message}`;
    write(fields ? `${head} ${JSON.stringify(fields)}` : head);
  };

  return { debug: at('debug'), info: at('info'), warn: at('warn'), error: at('error') };
}

/** A logger that swallows everything - the default when none is injected (tests, quiet runs). */
export const nullLogger = /** @type {Logger} */ ({
  debug() {},
  info() {},
  warn() {},
  error() {},
});
