import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  for (const file of ['image/main', 'image/current', 'bot']) write(file, '1111111');
  write('data/jarvis.db', 'old');
  write('.env', '');
  const env = { ...process.env, PATH: join(cwd, bin) + delimiter + process.env.PATH, WAIT_S: '0' };
  return { read, write, run: (shell, ...args) => spawnSync(shell, args, { cwd, env, encoding: 'utf8' }) };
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
