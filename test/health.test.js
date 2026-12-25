import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isFresh } from '../src/health.js';

test('health: a recent heartbeat is fresh; an old, missing, or garbage one is not', () => {
  const now = 1_000_000;
  assert.equal(isFresh('999000', now, 5000), true); // 1000ms old, within the window
  assert.equal(isFresh(`  ${now}  `, now, 5000), true); // just stamped (whitespace tolerated)
  assert.equal(isFresh(String(now + 1000), now, 5000), true); // a future stamp still counts as fresh

  assert.equal(isFresh('990000', now, 5000), false); // 10000ms old, past the window
  assert.equal(isFresh('', now, 5000), false); // empty
  assert.equal(isFresh('not-a-number', now, 5000), false); // garbage
  assert.equal(isFresh('0', now, 5000), false); // zero is not a real stamp
});

test('health: the program that Docker runs ends with 0 only after a recent heartbeat', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'data'));
  // The path is written out and not imported, because scripts/backup.sh has the same one.
  const check = (heartbeat) => {
    if (heartbeat) writeFileSync(join(cwd, 'data/health'), heartbeat);
    return spawnSync(process.execPath, [join(import.meta.dirname, '../src/health-check.js')], { cwd }).status;
  };
  assert.equal(check(), 1);
  assert.equal(check(String(Date.now())), 0);
  assert.equal(check(String(Date.now() - 60_000)), 0); // the bot writes one every 20 seconds, and can miss some
  assert.equal(check('1000'), 1); // not counted from now: the program runs on the real date, also in npm run test:later
});
