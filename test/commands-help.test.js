import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import { commands } from '../src/commands/index.js';

function setup(opts = { owner: 'boss' }) {
  const store = createStore();
  if (opts.owner) createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const handle = createDispatcher(createRegistry(commands), { ...opts, store });
  return async (text, sender, level = 'group') => toPlain(await handle({ text, sender, level, chatId: 'c' }));
}

test('help: starts with how to ask, in both languages', async () => {
  const out = await setup()('jarvis help', 'guest');
  assert.match(out, /^Întreabă-mă ce vrei să știi, de exemplu jarvis când e ședința atlas\?\nAsk me what you need to know, such as jarvis when is the atlas meeting\?\nCommands\n/);
});

test('help: lists what the reader can send, and nothing else', async () => {
  const say = setup();
  const [guest, admin, owner] = [await say('jarvis help', 'guest'), await say('jarvis help', 'ana'), await say('jarvis help', 'boss')];
  assert.doesNotMatch(guest, /For admins|For the owner|save:|shutdown:/);
  assert.match(admin, /For admins\n- save: /);
  assert.doesNotMatch(admin, /For the owner|shutdown:/);
  assert.match(owner, /- whoami:[\s\S]*For admins\n- save:[\s\S]*For the owner\n- reset:/);
});

test('help <command>: explains one command, and who may use it', async () => {
  const say = setup();
  assert.match(await say('jarvis help ping', 'guest'), /^ping: Check the bot is alive\.\nUsage: jarvis ping\nWho: anyone\n\nAnswers/);
  assert.match(await say('jarvis help save', 'guest'), /Who: admins only\n[\s\S]*saves it only after you answer jarvis yes/);
  assert.match(await say('jarvis help shutdown', 'guest'), /Who: the owner only/);
});

test('help: says how the owner is made, only while there is none and only in private', async () => {
  const fresh = setup({});
  assert.match(await fresh('jarvis help', 'guest', 'private'), /no owner yet: send jarvis admin claim here/);
  assert.doesNotMatch(await fresh('jarvis help', 'guest', 'group'), /admin claim/);
  assert.doesNotMatch(await setup()('jarvis help', 'guest', 'private'), /admin claim/);
});
