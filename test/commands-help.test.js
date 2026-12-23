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

const save = async (say, text) => {
  await say(`jarvis save\n${text}`, 'boss');
  assert.match(await say('jarvis yes', 'boss'), /^Saved/);
};

test('help: says what Jarvis is, how to ask, and what it does not do', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const say = setup();
  await save(say, 'add Cantină/program\ntext: 12-15\n\nadd Orion/meeting\nwhen: 14.01 10:00');
  assert.equal(await say('jarvis help', 'guest'), [
    'I am Jarvis, a bot. I answer from what my admins have saved: dates, places, deadlines, rules and links.',
    '',
    'Start every message with my name, here or in a private chat, because I do not read the others:',
    '- jarvis what do you know about Orion?',
    '- jarvis what is on tomorrow?',
    '- jarvis what deadlines are there?',
    '- jarvis what is new?',
    '',
    'I know about: Orion, Cantină',
    '',
    'I send no reminders, and I do not write when something changes. If something is wrong, tell one of my admins.',
    'În română: jarvis ajutor',
  ].join('\n'));
  assert.equal(await say('jarvis ajutor', 'guest', 'private'), [
    'Sunt Jarvis, un bot. Răspund din ce au salvat adminii mei: date, locuri, termene, reguli și linkuri.',
    '',
    'Începe fiecare mesaj cu numele meu, și aici, în privat, pentru că pe celelalte nu le citesc:',
    '- jarvis ce știi despre Orion?',
    '- jarvis ce avem mâine?',
    '- jarvis ce termene sunt?',
    '- jarvis ce e nou?',
    '',
    'Știu despre: Orion, Cantină',
    '',
    'Nu trimit mementouri și nu scriu când se schimbă ceva. Dacă ceva e greșit, spune-i unuia dintre adminii mei.',
    'In English: jarvis help',
  ].join('\n'));
});

test('help: every example it gives has an answer', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const say = setup();
  await save(say, 'add Orion/report\nkind: deadline\nwhen: 23.12');
  for (const word of ['help', 'ajutor']) {
    const examples = (await say(`jarvis ${word}`, 'guest')).split('\n').filter((l) => l.startsWith('- jarvis')).map((l) => l.slice(2));
    assert.equal(examples.length, 4);
    for (const example of examples) assert.match(await say(example, 'guest'), /Orion: report/, example);
  }
});

test('help: a name, a greeting or a question about the bot gets the same introduction', async () => {
  const say = setup();
  const [en, ro] = [await say('jarvis help', 'guest'), await say('jarvis ajutor', 'guest')];
  for (const text of ['jarvis hello', 'jarvis who are you?', 'jarvis what can you do?', 'jarvis how does this work?', 'jarvis help me']) assert.equal(await say(text, 'guest'), en, text);
  for (const text of ['jarvis salut', 'jarvis cine ești?', 'jarvis ce poți să faci?', 'jarvis cum te folosesc?', 'jarvis ajutor te rog', 'jarvis']) assert.equal(await say(text, 'guest'), ro, text);
});

test('help: with nothing saved it says so, and gives no example that would find nothing', async () => {
  const out = await setup()('jarvis help', 'guest');
  assert.match(out, /links\.\n\nNothing is saved yet\.\n\nI send no reminders/);
  assert.doesNotMatch(out, /tomorrow/);
});

test('help: lists what the reader can send, and nothing to somebody who only asks', async () => {
  const say = setup();
  const [guest, admin, owner] = [await say('jarvis help', 'guest'), await say('jarvis help', 'ana'), await say('jarvis help', 'boss')];
  assert.doesNotMatch(guest, /jarvis (?:save|whoami|shutdown)/);
  assert.match(admin, /\nAs an admin you can also send:\n- jarvis save: Save something new, or change what is saved\.\n[\s\S]*\n- jarvis ping: Check that I am here\.\n/);
  assert.doesNotMatch(admin, /shutdown/);
  assert.match(owner, /\n\nOnly the owner can send:\n- jarvis reset: Delete everything that is saved\.\n[\s\S]*\n\njarvis help save shows how to save something, and jarvis help list how to use a command\.$/);
  assert.match(await say('jarvis ajutor', 'ana'), /\nCa admin poți trimite și:\n- jarvis save: Salvează ceva nou sau schimbă ce e salvat\.\n/);
});

test('help: names what people can ask about, the newest first, in every chat', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const say = setup();
  const names = async (sender, level) => /^I know about: (.*)$/m.exec(await say('jarvis help', sender, level))?.[1];
  await save(say, 'add Orion/meeting\nwhen: 14.01 10:00\n\nadd Cantină/program\ntext: 12-15\n\nadd orion/report\nkind: deadline\nwhen: 21.12\n\nadd parcare\ntext: Până la 22.\n\nadd Orion/plan\ntext: x\n\nadd picnic\nwhen: 21.12\n\nadd târg\ntext: x\nuntil: 22.12');
  assert.equal(await names('guest', 'group'), 'Târg, Orion, Parcare, Cantină'); // the picnic was yesterday
  assert.equal(await names('boss', 'private'), 'Târg, Orion, Parcare, Cantină');
  t.mock.timers.setTime(new Date('2026-12-23T12:00').getTime());
  await save(say, 'retire parcare');
  assert.equal(await names('guest', 'private'), 'Orion, Cantină');
  await save(say, Array.from({ length: 21 }, (_, n) => `add s${n}/plan\ntext: x`).join('\n\n'));
  assert.match(await names('ana', 'group'), /^S20, S19, [^a-z]*, S1 and 3 more$/);
  assert.match(await say('jarvis ajutor', 'guest'), /, S1 și încă 3\n/);
});

test('help <command>: explains one command, and who may use it', async () => {
  const say = setup();
  assert.match(await say('jarvis help ping', 'guest'), /^jarvis ping: Check that I am here\.\n\nI answer "pong"/);
  assert.match(await say('jarvis help save', 'guest'), /^jarvis save \(only for admins\): [\s\S]*Then jarvis yes saves it, and jarvis no drops it\./);
  assert.match(await say('jarvis ajutor save', 'guest'), /^jarvis save \(doar pentru admini\): [\s\S]*Apoi jarvis da salvează, iar jarvis nu renunță\./);
  assert.match(await say('jarvis help shutdown', 'guest'), /^jarvis shutdown \(only for the owner\): /);
});

test('help save: shows plain words where they work, and the fixed form where they do not', async () => {
  const on = await setup({ owner: 'boss', ask: async () => undefined })('jarvis help save', 'ana');
  assert.match(on, /- jarvis save New: a customer visit on 27 January[\s\S]*The fixed form works too: jarvis help form shows it\./);
  const off = await setup()('jarvis help save', 'ana');
  assert.match(off, /in the fixed form[^\n]*\njarvis save\nadd atlas\/meeting\n/);
  assert.doesNotMatch(off, /customer visit/);
});

test('help form: every example of the fixed form can be saved as it is written', async () => {
  const say = setup();
  for (const word of ['help', 'ajutor']) {
    const out = await say(`jarvis ${word} form`, 'boss');
    const block = /\n(jarvis save\nadd [\s\S]+?)\n\n/.exec(out)[1];
    assert.match(await say(block, 'boss'), /jarvis (?:yes|da)/, block);
    const values = [...out.matchAll(/^- (when|where|for|kind|certainty|until|points): (.+)$/gm)];
    assert.ok(values.length >= 7, out);
  }
});

test('help: says how the owner is made, only while there is none and only in private', async () => {
  const fresh = setup({});
  assert.match(await fresh('jarvis help', 'guest', 'private'), /I have no owner yet: send jarvis admin claim here/);
  assert.match(await fresh('jarvis ajutor', 'guest', 'private'), /Încă nu am proprietar: trimite jarvis admin claim aici/);
  assert.doesNotMatch(await fresh('jarvis help', 'guest', 'group'), /admin claim/);
  assert.doesNotMatch(await setup()('jarvis help', 'guest', 'private'), /admin claim/);
});
