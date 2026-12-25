import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createStore } from '../src/store/index.js';

const MAIN = fileURLToPath(new URL('../src/whatsapp-main.js', import.meta.url));
const asModule = (code) => `data:text/javascript,${encodeURIComponent(code)}`;

/**
 * Run the bot in `cwd` with an adapter that never connects anywhere: it runs `start`, which ends the process
 * the way WhatsApp does when it refuses the account, with `onFatal()`. `ask` sends a message and prints the answer.
 * Like the real one, it stops when every message is answered, and then prints "stopped".
 */
function runBot(cwd, start) {
  const adapter = asModule(`import { existsSync, readdirSync } from 'node:fs';
const asked = [];
let isFull = false; // the session cannot be written
export const createWhatsAppAdapter = ({ onFatal, onLogout, handled, learn }) => ({ send: (_, text) => console.log(text), logout: async () => { console.log('unlinked'); if (isFull) throw new Error('database or disk is full'); }, stop: async () => { await Promise.allSettled(asked); console.log('stopped'); }, start({ onMessage }) {
  const ask = (text, sender = '40700000001@s.whatsapp.net') => { asked.push(onMessage({ text, sender, chatId: 'x', level: 'private' })); return asked.at(-1); };
  ${start}
} });`);
  const sdk = asModule(`export const RuntimeConnection = { forSpawnedStdio: (o) => o };
export class CopilotClient { rpc = { account: { getQuota: async () => ({ quotaSnapshots: { premium_interactions: { remainingPercentage: 50 } } }) } }; async start() {} async stop() {} }`);
  const hook = asModule(`import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => {
  const url = name.endsWith('/adapter.js') ? ${JSON.stringify(adapter)} : name === '@microsoft/copilot-sdk' ? ${JSON.stringify(sdk)} : undefined;
  return url ? { url, shortCircuit: true } : next(name, context);
} });`);
  return spawnSync(process.execPath, ['--import', hook, MAIN], {
    cwd,
    env: { ...process.env, JARVIS_DB: '', JARVIS_AUTH_DB: '', LOG_LEVEL: '', JARVIS_OWNER: '+40700000001', COPILOT_GITHUB_TOKEN: 't' },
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

test('whatsapp main: the owner is told whether there is a daily copy, and what is left for plain words', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-main-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const backups = join(cwd, 'data', 'backups');
  mkdirSync(join(cwd, 'data'));
  writeFileSync(backups, 'a file where the folder should be');
  const without = runBot(cwd, "ask('jarvis status').then(onFatal)");
  assert.match(without.stdout, /There is no daily copy of the data/);
  assert.match(without.stdout, /, 50% of the credits of this month left/);
  rmSync(backups);
  const whole = runBot(cwd, "const wait = setInterval(() => { if (!readdirSync('data/backups').some((name) => name.startsWith('jarvis-'))) return; clearInterval(wait); ask('jarvis status').then(onFatal); }, 10)");
  assert.match(whole.stdout, /All is well/);
});

test('whatsapp main: every way to stop has its exit code, and a reset keeps who is the owner and what recognizes people', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-main-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'data'));
  // Docker starts the bot again after every code but 0. The reset comes last, because the store is looked at after it.
  const ways = [
    ["await ask('jarvis restart')", 1], ["await ask('jarvis shutdown now')", 0], ["await ask('jarvis logout now')", 1], ['onLogout()', 1], ["Promise.reject(new Error('x'))", 1], ["setImmediate(() => { throw new Error('x'); })", 1],
    ["isFull = true; await ask('jarvis logout now')", 1],
    // While a stop waits for the answers under way, the last word of the owner counts, and a takeover by another client. Nothing else does.
    ["ask('jarvis restart'); await ask('jarvis shutdown now')", 0], ["ask('jarvis shutdown now'); await ask('jarvis restart')", 1], ["await ask('jarvis restart'); onFatal()", 0],
    ["ask('jarvis shutdown now'); await ask('jarvis logout now')", 1], ["ask('jarvis shutdown now'); await ask('jarvis reset all')", 1],
    ["await ask('jarvis restart'); process.emit('SIGTERM')", 1], ["await ask('jarvis shutdown now'); onLogout()", 0], ["await ask('jarvis shutdown now'); process.emit('uncaughtException', new Error('x'))", 0],
    ["await ask('jarvis reset all')", 1],
  ];
  for (const [n, [way, code]] of ways.entries()) {
    writeFileSync(join(cwd, 'data', 'health'), 'of the last run');
    const run = runBot(cwd, `(async () => {
      console.log('health file:', existsSync('data/health'));
      handled.first('m1');
      learn({ participant: '5@lid', participantAlt: '40700000001@s.whatsapp.net' });
      await ask('jarvis save\\nadd atlas/note${n}\\nkind: deadline\\ntext: x', '5@lid');
      await ask('jarvis yes', '5@lid');
      ${way};
    })()`);
    assert.equal(run.status, code, `${way}\n${run.stdout}${run.stderr}`);
    assert.match(run.stdout, /health file: false.*Saved.*stopped/s, way);
    assert.equal(run.stdout.includes('unlinked'), way.includes('logout'), way);
    // The bot starts again with the session that is still there, so only this line says why no QR code comes.
    assert.equal(/\[error\] the session could not be deleted \{"error":"database or disk is full"\}/.test(run.stderr), way.includes('isFull'), `${way}\n${run.stderr}`);
    // With these handlers Node does not print where an error comes from, so the log has to say it.
    assert.equal(/\[error\] un.*"stack":"Error: x\\n/.test(run.stderr), way.includes('new Error'), `${way}\n${run.stderr}`);
  }
  const store = createStore({ path: join(cwd, 'data', 'jarvis.db') });
  assert.deepEqual([store.kb.heads(), ...['owner', 'wa-identity', 'handled'].map((name) => store.scoped(name).list())].map((all) => all.length), [0, 1, 2, 1]);
  store.close();
});
