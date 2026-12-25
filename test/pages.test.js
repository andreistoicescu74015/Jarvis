// The README and the pages of the wiki, against the code: the conversations in them, the messages they give as examples,
// their links, the commands and the settings they list, and the lines of the log they quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { commands } from '../src/commands/index.js';
import { createAdmins } from '../src/core/admins.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { createRegistry } from '../src/core/registry.js';
import { createStore } from '../src/store/index.js';
import { SETS, whole } from './fixtures/plain-words.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const WIKI = readdirSync(new URL('../wiki', import.meta.url)).map((name) => `wiki/${name}`);
const PAGES = ['README.md', ...WIKI];
/** The program files in a folder and in the folders in it. */
const under = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).filter((name) => name.endsWith('.js')).map((name) => `${dir}/${name.replaceAll('\\', '/')}`);

// Who writes in the conversations and the examples of a page: somebody in a group, unless it says otherwise.
const PRIVATE = { 'wiki/How-it-works.md': 'ana', 'wiki/Recording-information.md': 'ana', 'wiki/Fixed-form.md': 'ana', 'wiki/Commands.md': 'boss', 'wiki/Running-Jarvis.md': 'boss', 'wiki/Deploying.md': 'boss' };

// What the pages ask about is invented. For a change in plain words, the answer of the language model is a recorded one.
const [SET] = SETS;
const RECORDED = new Map(SET.changes.map((c) => [c.message, c.answer]));

const words = (text) => text.replace(/\s+/g, ' '); // a long line of a reply goes on over the next one in a page

const atNoon = (t) => t.mock.timers.enable({ apis: ['Date'], now: new Date(`${SET.now}T12:00`) });

/** A bot with an owner, an admin and some entries. */
async function setup(t, page) {
  const store = createStore();
  t.after(() => store.close());
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lifecycle = Object.fromEntries(['shutdown', 'restart', 'wipe', 'logout'].map((name) => [name, () => {}]));
  const ask = async ({ prompt }) => {
    assert.ok(RECORDED.has(prompt), `${page} shows a change that was never tried: ${prompt}`);
    return whole(RECORDED.get(prompt));
  };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ask, lifecycle, resolveUser: (typed) => typed.replaceAll(' ', '') });
  const say = async (text, sender = PRIVATE[page] ?? 'guest') => toPlain((await handle({ text, sender, level: PRIVATE[page] ? 'private' : 'group', chatId: 'chat' })) ?? '');
  for (const message of [SET.weeks, ...SET.base.map((statements) => `save\n${statements}`)]) {
    await say(`jarvis ${message}`, 'boss');
    await say('jarvis yes', 'boss');
  }
  assert.equal(store.kb.heads().length, 20);
  return say;
}

/** The conversations of a page: blocks in which "You:" and "Jarvis:" take turns, and a turn goes on under its first line. */
const talksIn = (page) =>
  [...page.matchAll(/^```\n(You: [\s\S]+?)^```$/gm)].map(([, block]) =>
    block.split(/^(?=(?:You|Jarvis):)/m).map((turn) => ({ who: turn.split(':')[0], text: turn.replace(/^\w+:/, '').split('\n').map((l) => l.replace(/^ {1,8}/, '')).join('\n').trim() })));

for (const page of PAGES) {
  const talks = talksIn(read(page));
  if (talks.length) {
    test(`${page}: Jarvis answers what the conversations show`, async (t) => {
      atNoon(t);
      const say = await setup(t, page);
      for (const turns of talks) {
        for (const [n, { who, text }] of turns.entries()) {
          if (who === 'You') assert.equal(turns[n + 1]?.who, 'Jarvis', text);
          else assert.equal(words(await say(turns[n - 1].text)), words(text), turns[n - 1].text);
        }
      }
    });
  }

  // Not the ones with a place to fill in, such as `jarvis save ...`, not what the server says, and not the correction of
  // a change, such as `jarvis no, at 10:00`, which needs one that waits.
  const examples = [...new Set([...read(page).replace(/^```[\s\S]*?^```$/gm, '').matchAll(/`((?:Hi )?jarvis(?: [^`]*)?)`/gi)].map((m) => m[1]))].filter((x) => !/\.\.\.|<|^jarvis (?:is stopped$|no, )/.test(x));
  if (examples.length) {
    test(`${page}: Jarvis understands every example`, async (t) => {
      atNoon(t);
      const wrong = [];
      const NOT = /^(?:I did not understand|Nu am înțeles|I did nothing|Nu am făcut|Nothing was saved|Nu am salvat|Nothing is saved about|Nu am nimic salvat despre|Only my|Doar )/;
      for (const example of examples) {
        const say = await setup(t, page);
        const reply = await say(example);
        if (!reply || NOT.test(reply)) wrong.push(`${example}\n${reply}`);
      }
      assert.deepEqual(wrong, []);
    });
  }
}

test('wiki/Fixed-form.md: every example of a time and of a field can be saved', async (t) => {
  atNoon(t);
  const page = read('wiki/Fixed-form.md');
  const codesIn = (row) => [...row.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const rowsOf = (heading) => [...page.split(`## ${heading}\n`)[1].split('\n## ')[0].matchAll(/^\| (.+?) \| (.+?) \|/gm)].slice(2);
  const lines = rowsOf('Times').flatMap(([, , examples]) => codesIn(examples).map((when) => `when: ${when}`));
  for (const [, names, examples] of rowsOf('The fields')) for (const name of codesIn(names)) for (const value of codesIn(examples)) if (name !== 'was') lines.push(`${name}: ${value}`);
  assert.ok(lines.length > 20);
  const wrong = [];
  for (const line of lines) {
    const say = await setup(t, 'wiki/Fixed-form.md');
    const reply = await say(`jarvis save\nadd Zeta/test\n${line}${line.startsWith('when') ? '' : '\nwhen: 20.01'}`);
    if (!reply.includes('jarvis yes')) wrong.push(`${line}\n${reply}`);
  }
  assert.deepEqual(wrong, []);
});

test('README.md: the lines for the terminal end with the answer', async (t) => {
  atNoon(t);
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { store });
  const [, lines] = /^```\n(jarvis admin claim\n[\s\S]+?)^```$/m.exec(read('README.md'));
  const replies = [];
  for (const line of lines.trim().split('\n')) replies.push(toPlain(await handle({ text: line.replaceAll('\\n', '\n'), sender: 'me', level: 'private', chatId: 'me' })));
  assert.match(replies.at(-1), /^Atlas: meeting\n/);
});

test('pages: every link to the wiki and to SECURITY.md leads to a page and a heading that exist', () => {
  const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-');
  const headings = new Map([...WIKI, 'SECURITY.md'].map((page) => [page.replace(/^wiki\/(.+)\.md$/, '$1'), [...read(page).matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]))]));
  const OURS = 'https://github.com/andreistoicescu74015/Jarvis';
  const files = [...PAGES, 'SECURITY.md', 'CONTRIBUTING.md', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/config.yml', ...under('src')];
  const broken = files.flatMap((file) => {
    const text = read(file);
    const links = [...text.matchAll(new RegExp(`${OURS}/(?:wiki|blob/main)/([\\w-]+(?:\\.md)?)(?:#([\\w-]+))?`, 'g')), ...text.matchAll(/\]\((SECURITY\.md)(?:#([\w-]+))?\)/g)].map((m) => [m[1], m[2]]);
    if (file.startsWith('wiki/')) links.push(...[...text.matchAll(/\]\((?!https?:)([\w-]*)(?:#([\w-]+))?\)/g)].map((m) => [m[1] || file.slice(5, -3), m[2]]));
    return links.filter(([page, heading]) => !headings.has(page) || (heading && !headings.get(page).includes(heading))).map((link) => `${file}: ${link.filter(Boolean).join('#')}`);
  });
  assert.deepEqual(broken, []);
});

/** The first two cells of each row in the tables of a text, without the heads. */
const rowsIn = (text) => [...text.matchAll(/^\| (?!-)(.+?) \| (.+?) \|(?!.*\n\| -)/gm)].map((m) => [m[1], m[2]]);

test('pages: every command and every setting has a row', () => {
  const named = rowsIn(read('wiki/Commands.md')).flatMap(([cell]) => [...cell.matchAll(/`jarvis (\w+)/g)].map((m) => m[1]));
  assert.deepEqual(commands.map((c) => c.name).filter((name) => !named.includes(name)), []);

  const settings = rowsIn(read('wiki/Running-Jarvis.md')).filter(([cell]) => /^`[A-Z_]+`$/.test(cell)).map((row) => row.join(' ').replaceAll('`', ''));
  const defaults = [...read('.env.example').matchAll(/^([A-Z_]+)=(.*)$/gm)].map(([, name, value]) => `${name} ${value || 'empty'}`);
  assert.deepEqual(settings.sort(), defaults.sort());
});

test('pages: the lines of the log and of update.sh that the pages quote are there', () => {
  const code = under('src').map(read).join('\n').replace(/^\s*(?:\/?\*|\/\/).*$/gm, ''); // a comment can have the same words
  const quoted = WIKI.flatMap((page) => [...read(page).matchAll(/\blog (?:says|has a line with) `([^`]+)`|`((?:wa|copilot): [^`]+)`/g)].map((m) => m[1] ?? m[2]));
  assert.ok(quoted.length > 5);
  assert.deepEqual(quoted.filter((line) => !code.includes(line)), []);

  // What stands at the three dots and after the comma comes from Docker.
  const script = read('deploy/update.sh').replace(/\$\(commit [^)]+\)/g, '1a2b3c4');
  const states = rowsIn(read('wiki/Deploying.md').split('### What the state means\n')[1].split('\n## ')[0]).flatMap(([cell]) => cell.replaceAll('`', '').split(/ ?\.\.\. ?|, (?:healthy|starting|unhealthy)/)).filter(Boolean);
  assert.ok(states.length > 8);
  assert.deepEqual(states.filter((line) => !script.includes(line)), []);
});
