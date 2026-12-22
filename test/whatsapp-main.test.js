import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const MAIN = fileURLToPath(new URL('../src/whatsapp-main.js', import.meta.url));
const asModule = (code) => `data:text/javascript,${encodeURIComponent(code)}`;

/**
 * Run the bot in `cwd` with an adapter that never connects anywhere: it runs `start`, which ends the process
 * the way WhatsApp does when it refuses the account, with `onFatal()`.
 */
function runBot(cwd, start) {
  const adapter = asModule(`import { readdirSync } from 'node:fs';
export const createWhatsAppAdapter = ({ onFatal }) => ({ send() {}, stop() {}, start() { ${start} } });`);
  const hook = asModule(`import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => (name.endsWith('/adapter.js') ? { url: ${JSON.stringify(adapter)}, shortCircuit: true } : next(name, context)) });`);
  return spawnSync(process.execPath, ['--import', hook, MAIN], {
    cwd,
    env: { ...process.env, JARVIS_DB: '', JARVIS_AUTH_DB: '', LOG_LEVEL: '' },
    encoding: 'utf8',
    timeout: 20_000,
  });
}

test('whatsapp main: makes the daily copy at the start, and a stop in the middle of it ends the process as usual', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-main-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const copies = () => readdirSync(join(cwd, 'data', 'backups'));

  const cut = runBot(cwd, 'onFatal()');
  assert.equal(cut.status, 0, cut.stderr);
  assert.ok(copies().includes('unfinished.db'), 'the bot was stopped before or after the copy, not in the middle');
  assert.ok(!copies().some((name) => name.startsWith('jarvis-')));

  const whole = runBot(cwd, "setInterval(() => { if (readdirSync('data/backups').some((name) => name.startsWith('jarvis-'))) onFatal(); }, 10)");
  assert.equal(whole.status, 0, whole.stderr);
  assert.equal(copies().length, 1);
  assert.match(copies()[0], /^jarvis-\d{4}-\d\d-\d\d\.db$/); // of jarvis.db only, not of the WhatsApp session
});
