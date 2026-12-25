import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const commandsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'commands');
const root = join(import.meta.dirname, '..');
const sources = readdirSync(join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => f.replaceAll('\\', '/'));
const filesWith = (re) => sources.filter((f) => re.test(readFileSync(join(root, 'src', f), 'utf8')));

// Architecture guard: commands are leaves. A command must never import another
// command (or any sibling in commands/). Shared behavior belongs in the core,
// reached via ctx - so commands stay independent, testable, and removable.
// `index.js` is exempt: it is the manifest that aggregates the leaves for the roots.
test('no command imports a sibling command', async () => {
  const files = (await readdir(commandsDir)).filter((f) => f.endsWith('.js') && f !== 'index.js');
  assert.ok(files.length > 0, 'expected at least one command');
  for (const file of files) {
    const src = await readFile(join(commandsDir, file), 'utf8');
    const importsSibling = /\bfrom\s+['"](\.\/|\.\.\/commands\/)/.test(src);
    assert.ok(!importsSibling, `${file} must not import a sibling command`);
  }
});

test('only one folder uses each library', () => {
  for (const [library, folder] of [['baileys', 'whatsapp'], ['qrcode-terminal', 'whatsapp'], ['node:sqlite', 'store'], ['@microsoft/copilot-sdk', 'ai']]) {
    const users = filesWith(new RegExp(`['"]${library}['"/]`));
    assert.ok(users.length > 0, `expected a file that uses ${library}`);
    for (const file of users) assert.ok(file.startsWith(`${folder}/`), `only src/${folder} uses ${library}, and not src/${file}`);
  }
});

test('Jarvis sends in one place, as the answer to a message, and saves in one place, after a yes', () => {
  // The one place that sends keeps the promise that Jarvis never writes first.
  assert.deepEqual(filesWith(/\badapter\??\.send\(/), ['core/app.js']);
  assert.deepEqual(filesWith(/\.sendMessage\(/), ['whatsapp/adapter.js']);
  // The one place that saves keeps the promise that nothing is saved without a yes. Undo is there too, and works at once on purpose.
  assert.deepEqual(filesWith(/\bkb\??\.(?:batch|undo)\(/), ['kb/edit.js']);
});

// Dependabot raises the version in the Dockerfile alone, and every other check would pass.
test('the image runs a version of Node that CI tests', () => {
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const [, image] = /^FROM node:(\d+)-/m.exec(read('Dockerfile'));
  const tested = /^ +node: \[(.+)\]$/m.exec(read('.github/workflows/ci.yml'))[1].split(', ');
  const message = `CI tests Node ${tested} and the image has ${image}: change the matrix in ci.yml and .nvmrc too`;
  assert.ok(tested.includes(image), message);
  assert.equal(read('.nvmrc').trim(), image, message);
  const [oldest] = /\d+/.exec(JSON.parse(read('package.json')).engines.node);
  assert.ok(tested.includes(oldest), `package.json allows Node ${oldest} and CI tests ${tested}: change engines.node or the matrix in ci.yml`);
});
