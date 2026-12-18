import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { server } from '../scripts/server.js';

/** Run an action and return the commands it would have run. */
function commands(argv) {
  const ran = [];
  const run = (program, args, { capture } = {}) => {
    ran.push([program, ...args].join(' '));
    return capture ? '/tmp/tmp.x' : undefined;
  };
  const folder = mkdtempSync(join(tmpdir(), 'jarvis-'));
  server(argv, { host: 'me@box', run, say: () => {}, backups: join(folder, 'backups') });
  rmSync(folder, { recursive: true });
  return ran;
}

test('server: every action that needs sudo gets a terminal, the state does not', () => {
  for (const action of ['install', 'log', 'update', 'start', 'stop']) assert.match(commands([action])[0], /^ssh -t me@box .*sudo /, action);
  assert.equal(commands(['connect'])[0], 'ssh me@box');
  assert.doesNotMatch(commands(['status'])[0], /sudo| -t me@box/);
});

test('server: a backup stops a running bot, copies the archive here and removes it from the server', () => {
  const [folder, copy, fetch, clean] = commands(['backup']);
  assert.equal(folder, 'ssh me@box mktemp -d');
  assert.match(copy, /flock 9[\s\S]*docker compose stop\n {2}trap "docker compose start" EXIT[\s\S]*\.\/backup\.sh \/tmp\/tmp\.x/);
  assert.match(fetch, /^scp -q me@box:\/tmp\/tmp\.x\/\* .*backups$/);
  assert.equal(clean, 'ssh me@box rm -rf /tmp/tmp.x');
});

test('server: a restore starts the bot again whatever happens, and leaves no copy behind', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jarvis-'));
  const file = join(folder, 'a b.tar.gz');
  writeFileSync(file, 'x');
  const ran = [];
  const run = (program, args, { capture } = {}) => {
    ran.push([program, ...args].join(' '));
    if (ran.length === 3) throw new Error('the archive is damaged');
    return capture ? '/tmp/tmp.x' : undefined;
  };
  assert.throws(() => server(['restore', file], { host: 'me@box', run }), /damaged/);
  assert.equal(ran[1], `scp -q ${file} me@box:/tmp/tmp.x/restore.tar.gz`);
  assert.match(ran[2], /docker compose down\ntrap "docker compose up -d --no-build" EXIT\n\.\/restore\.sh \/tmp\/tmp\.x\/restore\.tar\.gz/);
  assert.equal(ran[3], 'ssh me@box rm -rf /tmp/tmp.x');
  rmSync(folder, { recursive: true });
});

test('server: a setting is asked for on the server, and its name cannot be a command', () => {
  const [line] = commands(['set', 'COPILOT_GITHUB_TOKEN']);
  assert.match(line, /^ssh -t me@box sudo bash -c '[\s\S]*read -rsp "Value of COPILOT_GITHUB_TOKEN [\s\S]*docker compose up -d --no-build'$/);
  assert.equal(line.split("'").length, 3); // nothing inside ends the quotes early
  for (const name of [undefined, '', 'lower', 'A=1', 'A; reboot', "A'"]) assert.throws(() => commands(['set', name]), /Usage: npm run server set <name>/, name);
});

test('server: says what is missing before it runs anything', () => {
  const run = () => assert.fail('nothing may run');
  assert.throws(() => server([], { host: 'me@box', run }), /npm run server <action>/);
  assert.throws(() => server(['toString'], { host: 'me@box', run }), /npm run server <action>/);
  assert.throws(() => server(['status'], { run }), /JARVIS_SERVER=user@host/);
  assert.throws(() => server(['restore', 'missing.tar.gz'], { host: 'me@box', run }), /There is no file missing\.tar\.gz/);
  assert.throws(() => server(['restore'], { host: 'me@box', run }), /Usage: npm run server restore <file>/);
});
