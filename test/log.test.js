import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, nullLogger } from '../src/core/log.js';

test('log: emits at or above the configured level, drops below', () => {
  const lines = [];
  const log = createLogger({ level: 'warn', sink: (l) => lines.push(l) });
  log.debug('d');
  log.info('i');
  log.warn('w');
  log.error('e');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /\[warn\] w$/);
  assert.match(lines[1], /\[error\] e$/);
});

test('log: serializes structured fields as JSON', () => {
  const lines = [];
  const log = createLogger({ level: 'info', sink: (l) => lines.push(l) });
  log.info('hello', { a: 1, b: 'x' });
  assert.match(lines[0], /\[info\] hello \{"a":1,"b":"x"\}/);
});

test('log: each line has the local time, in winter and in summer', (t) => {
  const { TZ } = process.env;
  process.env.TZ = 'Europe/Bucharest';
  t.after(() => {
    if (TZ === undefined) delete process.env.TZ;
    else process.env.TZ = TZ;
  });
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 18, 22, 16, 2) });
  const lines = [];
  const log = createLogger({ level: 'info', sink: (l) => lines.push(l) });
  log.info('tick');
  t.mock.timers.setTime(Date.UTC(2026, 6, 1, 9, 5, 0));
  log.info('tock');
  assert.deepEqual(lines, ['2026-12-19 00:16:02 [info] tick', '2026-07-01 12:05:00 [info] tock']);
});

test('log: nullLogger swallows everything without throwing', () => {
  assert.doesNotThrow(() => {
    nullLogger.debug('x');
    nullLogger.info('x');
    nullLogger.warn('x');
    nullLogger.error('x', { k: 1 });
  });
});
