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

test('help: ends with the names of the subjects, the newest first, in every chat', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const say = setup();
  const last = async (sender, level) => (await say('jarvis help', sender, level)).split('\n').at(-1);
  const save = async (text) => {
    await say(`jarvis save\n${text}`, 'boss');
    assert.match(await say('jarvis yes', 'boss'), /^Saved/);
  };
  assert.doesNotMatch(await say('jarvis help', 'guest'), /Subjects/);
  await save('add Orion/meeting\nwhen: 14.01 10:00\n\nadd Cantină/program\ntext: 12-15\n\nadd orion/report\nkind: deadline\nwhen: 21.12\n\nadd parcare\ntext: Până la 22.\n\nadd Orion/plan\ntext: x\n\nadd picnic\nwhen: 21.12\n\nadd târg\ntext: x\nuntil: 22.12');
  assert.equal(await last('guest', 'group'), 'Subiecte / Subjects: Târg, Orion, Parcare, Cantină'); // the picnic was yesterday
  assert.equal(await last('boss', 'private'), 'Subiecte / Subjects: Târg, Orion, Parcare, Cantină');
  t.mock.timers.setTime(new Date('2026-12-23T12:00').getTime());
  await save('retire parcare');
  assert.equal(await last('guest', 'private'), 'Subiecte / Subjects: Orion, Cantină');
  await save(Array.from({ length: 21 }, (_, n) => `add s${n}/plan\ntext: x`).join('\n\n'));
  assert.match(await last('ana', 'group'), /^Subiecte \/ Subjects: S20, S19, [^a-z]*, S1, și încă 3 \/ and 3 more$/);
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
