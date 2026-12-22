import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { dayOf } from '../kb/calendar.js';

const KEPT = 14;
const HOUR_MS = 3_600_000;
const COPY = /^jarvis-\d{4}-\d\d-\d\d\.db$/;

/**
 * One copy of the database for each day, made while the bot runs: the way back after a mistake. The file named
 * after the day is also what tells that the day has its copy, so a bot that restarts does not make another.
 *
 * @param {{
 *   store: import('./index.js').Store,
 *   dir: string,
 *   log: import('../core/log.js').Logger,
 *   now?: () => number,
 * }} deps
 */
export function createDailyCopy({ store, dir, log, now = () => Date.now() }) {
  // A copy gets the name of its day once it is complete. What a crash or a stop leaves behind has this name on
  // every day, so the next copy finds and deletes it. SQLite itself deletes the journal that was next to it.
  const unfinished = join(dir, 'unfinished.db');
  let failedOn = '';

  /** Make the copy of today, unless it is there. It never throws: the bot works without it. */
  async function copy() {
    const day = dayOf(now());
    const today = `jarvis-${day}.db`;
    const file = join(dir, today);
    if (existsSync(file)) return;
    try {
      mkdirSync(dir, { recursive: true });
      rmSync(unfinished, { force: true });
      try {
        await store.copyTo(unfinished);
        renameSync(unfinished, file);
      } finally {
        rmSync(unfinished, { force: true }); // the bot needs the space on a disk that is full
      }
      // One from a day when the clock was wrong and ahead does not count, and stays.
      const copies = readdirSync(dir).filter((name) => COPY.test(name) && name <= today).sort();
      for (const name of copies.slice(0, -KEPT)) rmSync(join(dir, name));
      log.info('the daily copy is made', { file });
    } catch (err) {
      // It is tried again every hour, and one line a day is enough to notice.
      if (failedOn !== day) log.error('the daily copy failed; it is tried again every hour', { error: err?.message ?? String(err) });
      failedOn = day;
    }
  }

  /** Make the copy of today now, and look every hour whether a new day needs one. */
  async function start() {
    await copy();
    setTimeout(start, HOUR_MS).unref();
  }

  return { copy, start };
}
