import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const onServer = { skip: process.platform === 'win32' }; // outside Git Bash, Windows has no shell for them

// Stands for Docker. The folder data/ is the volume, image/ has the commit behind each tag, and bot the commit that
// runs. With a file named offline a pull fails, and with one named full a copy of the data. The commit 2222222
// does not connect, changes the data and fills the disk.
const DOCKER = `for last; do :; done
case "$*" in
  "compose run"*)
    case $last in *"tar czf"*) [ ! -e full ] || exit 1 ;; esac
    exec sh -c "$(printf %s "$last" | sed "s|/app/data|./data|g")" ;;
  *" config "*) echo jarvis:main ;;
  "image inspect"*) cat "image/\${last##*:}" ;;
  *State.Running*) [ -e bot ] && echo true ;;
  *State.Health*) if grep -q 2222222 bot; then echo unhealthy; else echo healthy; fi ;;
  pull*) [ ! -e offline ] ;;
  tag*) cp "image/\${2##*:}" "image/\${3##*:}" ;;
  "compose stop") rm bot ;;
  "compose up"*) cp image/current bot; if grep -q 2222222 bot; then echo new >data/jarvis.db; touch full; fi ;;
  "compose logs"*) echo "the log of the bot" ;;
esac`;

/** A folder with the scripts of a server and a connected bot, where `programs` stand for the ones of the machine. */
function setup(t, programs, bin = 'bin') {
  const cwd = mkdtempSync(join(tmpdir(), 'jarvis-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const folder of [bin, 'data', 'image']) mkdirSync(join(cwd, folder), { recursive: true });
  for (const script of ['deploy/update.sh', 'scripts/backup.sh', 'scripts/restore.sh']) copyFileSync(join(ROOT, script), join(cwd, basename(script)));
  for (const [name, lines] of Object.entries(programs)) writeFileSync(join(cwd, bin, name), `#!/bin/sh\n${lines}\n`, { mode: 0o755 });
  const read = (file) => readFileSync(join(cwd, file), 'utf8').trim();
  const write = (file, text) => writeFileSync(join(cwd, file), `${text}\n`);
  const has = (file) => existsSync(join(cwd, file));
  const list = (folder) => readdirSync(join(cwd, folder));
  for (const file of ['image/main', 'image/current', 'bot']) write(file, '1111111');
  write('data/jarvis.db', 'old');
  write('.env', '');
  const env = { ...process.env, PATH: join(cwd, bin) + delimiter + process.env.PATH, WAIT_S: '0' };
  return { read, write, has, list, run: (shell, ...args) => spawnSync(shell, args, { cwd, env, encoding: 'utf8' }) };
}

test('restore.sh: brings the data back, and replaces nothing when the present data cannot be copied', onServer, (t) => {
  const { read, write, run } = setup(t, { docker: DOCKER });
  const archive = run('sh', 'backup.sh', 'older').stdout.trim();
  write('data/jarvis.db', 'new');
  assert.equal(run('sh', 'restore.sh', archive).status, 0);
  assert.equal(read('data/jarvis.db'), 'old');

  write('data/jarvis.db', 'new');
  write('full', '');
  const { status, stderr } = run('sh', 'restore.sh', archive);
  assert.equal(status, 1);
  assert.match(stderr, /nothing was replaced/);
  assert.equal(read('data/jarvis.db'), 'new');
});

// The wait for a new version ends at the first look at a healthy one, so a test with WAIT_S=1 does not sleep. With the 0
// of setup() there is no look at all, and every update that is checked goes back.
test('update.sh: installs a newer version that connects, and keeps the one before it and a copy of the data', onServer, (t) => {
  const { read, write, has, list, run } = setup(t, { docker: DOCKER, flock: '' });
  const update = () => run('env', 'WAIT_S=1', 'bash', 'update.sh');
  write('image/main', '3333333');
  const { status, stdout } = update();
  assert.deepEqual([status, stdout], [0, 'updating from 1111111 (healthy) to 3333333\nupdated and healthy\n']);
  assert.deepEqual([read('bot'), read('image/previous'), has('.rejected'), list('backups').length], ['3333333', '1111111', false, 1]);
  assert.equal(update().stdout, 'running 3333333, healthy; no newer image\n');
});

test('update.sh: does not go back when the old version was not connected either', onServer, (t) => {
  const { read, write, has, run } = setup(t, { docker: DOCKER, flock: '' });
  for (const file of ['image/current', 'bot']) write(file, '2222222');
  write('image/main', '3333333');
  const { status, stdout } = run('env', 'WAIT_S=1', 'bash', 'update.sh');
  assert.deepEqual([status, stdout.trim().split('\n').at(-1)], [0, 'updated; not checked, because the old container was unhealthy']);
  assert.deepEqual([read('bot'), has('.rejected')], ['3333333', false]);
});

test('update.sh: installs nothing when the data cannot be copied, and does not try that version again', onServer, (t) => {
  const { read, write, run } = setup(t, { docker: DOCKER, flock: '' });
  const update = () => run('env', 'WAIT_S=1', 'bash', 'update.sh');
  write('image/main', '3333333');
  write('full', '');
  const { status, stderr } = update();
  assert.equal(status, 1);
  assert.match(stderr, /^the data could not be copied, so 3333333 is not installed$/m);
  assert.deepEqual([read('bot'), read('image/current')], ['1111111', '1111111']);
  assert.equal(update().stdout, 'running 1111111, healthy; the newer 3333333 did not work\n');
});

test('update.sh: a backup leaves the bot as it was, and one that was stopped runs again only after a start', onServer, (t) => {
  const { read, has, list, run } = setup(t, { docker: DOCKER, flock: '' });
  assert.equal(run('bash', 'update.sh', 'backup', 'out').status, 0);
  assert.deepEqual([read('bot'), list('out').length], ['1111111', 1]);

  run('bash', 'update.sh', 'stop');
  assert.equal(run('bash', 'update.sh', 'backup', 'out2').status, 0);
  assert.deepEqual([has('bot'), list('out2').length], [false, 1]);
  assert.equal(run('bash', 'update.sh').stdout, 'jarvis is stopped\n');
  assert.equal(has('bot'), false);
  assert.equal(run('bash', 'update.sh', 'start').status, 0);
  assert.equal(read('bot'), '1111111');
});

test('update.sh: goes back from a version that does not connect, also on a full disk, and says so last', onServer, (t) => {
  const { read, write, run } = setup(t, { docker: DOCKER, flock: '' });
  write('image/main', '2222222');
  const { status, stderr } = run('bash', 'update.sh');
  assert.equal(status, 1);
  assert.equal(stderr.trim().split('\n').at(-1), 'the new image is unhealthy after 0 s; going back');
  assert.deepEqual([read('bot'), read('data/jarvis.db')], ['1111111', 'old']);
});

test('update.sh: says how the bot is, also when GitHub gives no answer', onServer, (t) => {
  const { write, run } = setup(t, { docker: DOCKER, flock: '' });
  write('offline', '');
  const { status, stdout } = run('bash', 'update.sh');
  assert.deepEqual([status, stdout], [1, 'running 1111111, healthy; could not look for a newer image\n']);
});

test('update.sh: opens the address of the monitor as it was typed, also one that is stored in quotes', onServer, (t) => {
  const { read, write, run } = setup(t, { docker: DOCKER, flock: '', curl: 'for last; do :; done; echo "$last" >opened' });
  write('.env', "JARVIS_PING_URL='https://status.example/push?status=up&ping='");
  assert.equal(run('bash', 'update.sh').status, 0);
  assert.equal(read('opened'), 'https://status.example/push?status=up&ping=');
});

test('install.sh: refuses a Docker without Compose, and the snap, before it downloads anything', onServer, (t) => {
  const install = (docker, bin) => {
    const { write, run } = setup(t, { docker, id: 'echo 0', curl: 'echo "the download starts"; exit 1' }, bin);
    write('install.sh', readFileSync(join(ROOT, 'deploy/install.sh'), 'utf8').replace('DIR=/opt/jarvis', 'DIR=.'));
    const { stdout, stderr } = run('bash', 'install.sh');
    return stdout + stderr;
  };
  assert.match(install('exit 125'), /^.*docker-compose-v2.*\n$/);
  assert.match(install('', 'snap/bin'), /^.*snap remove docker.*\n$/);
  assert.equal(install(''), 'the download starts\n');
});
