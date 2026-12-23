import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  try {
    server(argv, { host: 'me@box', run, say: () => {}, backups: join(folder, 'backups') });
  } finally {
    rmSync(folder, { recursive: true });
  }
  return ran;
}

test('server: every action that needs sudo gets a terminal, the state does not', () => {
  for (const action of ['install', 'log', 'update', 'start', 'stop']) assert.match(commands([action])[0], /^ssh -t me@box .*sudo /, action);
  assert.equal(commands(['connect'])[0], 'ssh me@box');
  assert.doesNotMatch(commands(['status'])[0], /sudo| -t me@box/);
});

test('server: a backup goes through update.sh, copies the archive here and removes it from the server', () => {
  const [folder, copy, fetch, clean] = commands(['backup']);
  assert.equal(folder, 'ssh me@box mktemp -d');
  assert.match(copy, /^ssh -t me@box sudo bash -c '[\s\S]*\.\/update\.sh backup \/tmp\/tmp\.x\nchown "\$SUDO_UID" \/tmp\/tmp\.x\/\*'$/);
  assert.match(fetch, /^scp -q me@box:\/tmp\/tmp\.x\/\* .*backups$/);
  assert.equal(clean, 'ssh me@box rm -rf /tmp/tmp.x');
});

test('server: a restore goes through update.sh, and leaves no copy behind when it fails', () => {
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
  assert.equal(ran[2], 'ssh -t me@box sudo /opt/jarvis/update.sh restore /tmp/tmp.x/restore.tar.gz');
  assert.equal(ran[3], 'ssh me@box rm -rf /tmp/tmp.x');
  rmSync(folder, { recursive: true });
});

test('server: a setting is asked for on the server, and its name cannot be a command', () => {
  const [line] = commands(['set', 'COPILOT_GITHUB_TOKEN']);
  assert.match(line, /^ssh -t me@box sudo bash -c '[\s\S]*read -rsp "Value of COPILOT_GITHUB_TOKEN [\s\S]*\.\/update\.sh start'$/);
  assert.equal(line.split("'").length, 3); // nothing inside ends the quotes early
  const [owner] = commands(['set', 'JARVIS_OWNER']);
  assert.match(owner, /with its country code/);
  assert.equal(owner.split("'").length, 3);
  assert.doesNotMatch(line, /country code/);
  for (const name of [undefined, '', 'lower', 'A=1', 'A; reboot', "A'"]) assert.throws(() => commands(['set', name]), /Usage: npm run server set <name>/, name);
});

test('server: the owner is stored as a number or as the id of an account, and nothing else is', { skip: process.platform === 'win32' }, (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-'));
  t.after(() => rmSync(cwd, { recursive: true }));
  writeFileSync(join(cwd, 'update.sh'), '#!/bin/sh\n', { mode: 0o755 });
  const script = commands(['set', 'JARVIS_OWNER'])[0].split("'")[1].replace('/opt/jarvis', '.');
  const stored = (typed) => {
    writeFileSync(join(cwd, '.env'), 'JARVIS_OWNER=before\n');
    spawnSync('bash', ['-c', script], { cwd, input: `${typed}\n` });
    return readFileSync(join(cwd, '.env'), 'utf8').trim().replace('JARVIS_OWNER=', '');
  };
  for (const typed of ['+40 712 345 678', '0040712345678', '40712345678@s.whatsapp.net']) assert.equal(stored(typed), '40712345678', typed);
  for (const typed of ['184729301847562@lid', '1847 2930 1847562 @lid', '184729301847562@lid, my 2nd phone', 'You are *184729301847562* - id `184729301847562@lid`.']) assert.equal(stored(typed), '184729301847562@lid', typed);
  for (const typed of ['0712345678', 'my number', 'abc@lid', '184729301847562:12@lid', 'You are *+40712345678* - id `40712345678@s.whatsapp.net`.']) assert.equal(stored(typed), 'before', typed);
  assert.equal(stored(''), '');
});

test('server: says what is missing before it runs anything', () => {
  const run = () => assert.fail('nothing may run');
  assert.throws(() => server([], { host: 'me@box', run }), /npm run server <action>/);
  assert.throws(() => server(['toString'], { host: 'me@box', run }), /npm run server <action>/);
  assert.throws(() => server(['status'], { run }), /JARVIS_SERVER=user@host/);
  assert.throws(() => server(['restore', 'missing.tar.gz'], { host: 'me@box', run }), /There is no file missing\.tar\.gz/);
  assert.throws(() => server(['restore'], { host: 'me@box', run }), /Usage: npm run server restore <file>/);
});
