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
    'I send no reminders, and I do not write when something changes. If something is wrong, ask in the group who my admins are and tell one of them.',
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
    'Nu trimit mementouri și nu scriu când se schimbă ceva. Dacă ceva e greșit, întreabă în grup cine sunt adminii mei și spune-i unuia dintre ei.',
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

test('help: the example about a saved name finds it, whatever the name is', async () => {
  for (const name of ['R&D', 'Fizică II', 'raport 2027', 'LA', 'HQ', 'mai', 'ce avem', 'what is on', 'today', 'luni', 'group 101', 'admin', 'help', 'new office', 'noutăți', 'deadlines', 'Școala nr. 5', 'program', 'IT', 'info']) {
    for (const under of ['', '/examen parțial']) {
      const say = setup();
      await save(say, `add ${name}${under}\ntext: Bring a pen.`);
      for (const word of ['help', 'ajutor']) {
        const [, example] = /\n- (jarvis (?:what do you know|ce știi) [^\n]+)\n/.exec(await say(`jarvis ${word}`, 'guest'));
        assert.match(await say(example, 'guest'), /\nBring a pen\.\n/, `${name}${under}: ${example}`);
      }
    }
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

test('help: lists what an admin can send in a private chat, and nothing to somebody who only asks', async () => {
  const say = setup();
  const [guest, admin, owner] = [await say('jarvis help', 'guest', 'private'), await say('jarvis help', 'ana', 'private'), await say('jarvis help', 'boss', 'private')];
  assert.doesNotMatch(guest, /jarvis (?:save|whoami|shutdown)/);
  assert.match(admin, / You are one of my admins: jarvis help save shows how to save something or correct it\.\n/);
  assert.match(admin, /\nAs an admin you can also send:\n- jarvis save: Save something new, or change what is saved\.\n- jarvis yes: [^\n]+\n- jarvis no: [\s\S]*\n- jarvis ping: Check that I am here\.\n/);
  assert.doesNotMatch(admin, /shutdown/);
  assert.match(owner, /\n\nOnly the owner can send:\n- jarvis reset: Delete everything that is saved\.\n[\s\S]*\n\nTo read more about one of them, send its name after jarvis help, such as jarvis help undo\.$/);
  assert.match(await say('jarvis ajutor', 'ana', 'private'), /\nCa admin poți trimite și:\n- jarvis save: Salvează ceva nou sau schimbă ce e salvat\.\n- jarvis da: [^\n]+\n- jarvis nu: /);
});

test('help: a group sees the same whoever asks, and an admin where the rest is', async () => {
  const say = setup();
  const guest = await say('jarvis help', 'guest');
  for (const sender of ['ana', 'boss']) assert.equal(await say('jarvis help', sender), `${guest}\n\nFor my admins: jarvis help in a private chat also shows what you can send.`);
});

test('help: a topic is found by its Romanian name too, and by the command with "help" after it', async () => {
  const say = setup();
  assert.match(await say('jarvis ajutor da', 'ana'), /^jarvis da \(doar pentru admini\): /);
  assert.match(await say('jarvis ajutor nu', 'ana'), /^jarvis nu \(doar pentru admini\): /);
  assert.match(await say('jarvis help yes', 'ana'), /^jarvis yes \(only for admins\): /);
  for (const text of ['jarvis ajutor form', 'jarvis ajutor forma fixă', 'jarvis ajutor câmpuri']) assert.match(await say(text, 'ana'), /^Forma fixă merge și când /, text);
  assert.equal(await say('jarvis undo help', 'ana'), await say('jarvis help undo', 'ana'));
  assert.equal(await say('jarvis save ajutor', 'ana'), await say('jarvis ajutor save', 'ana'));
});

test('help: other words for a command lead an admin to its name, and nothing is run', async () => {
  const say = setup();
  await say('jarvis what is on today?', 'boss');
  for (const [text, name] of [['stop', 'shutdown'], ['turn off', 'shutdown'], ['reboot', 'restart'], ['log out', 'logout'], ['version', 'status'], ['settings', 'status'], ['history', 'list'], ['show everything', 'list'], ['number the weeks', 'weeks'], ['undo the last change', 'undo'], ['take it back', 'undo'], ['delete everything', 'reset']]) {
    assert.match(await say(`jarvis ${text}`, 'boss'), new RegExp(`^The command for that is jarvis ${name}\\. jarvis help ${name} explains it\\.$`), text);
  }
  for (const [text, name] of [['oprește-te', 'shutdown'], ['repornește', 'restart'], ['deconectează-te', 'logout'], ['setări', 'status'], ['istoric', 'list'], ['săptămânile', 'weeks'], ['retrage ultima salvare', 'undo'], ['șterge tot', 'reset'], ['save șterge tot', 'reset']]) {
    assert.match(await say(`jarvis ${text}`, 'boss'), new RegExp(`^Comanda pentru asta e jarvis ${name}\\. jarvis ajutor ${name} o explică\\.$`), text);
  }
  assert.match(await say('jarvis delete everything', 'ana'), /^(?:Doar proprietarul meu poate face asta\.\n)?Only my owner can do that\.$/);
  assert.match(await say('jarvis ce comenzi ai?', 'guest'), /^Sunt Jarvis, un bot\./);
  assert.doesNotMatch(await say('jarvis șterge tot', 'guest'), /reset/);
  // A name that is saved comes first.
  const other = setup();
  await save(other, 'add istoric/plan\ntext: În arhivă.');
  assert.match(await other('jarvis istoric', 'boss'), /^Istoric: plan\n/);
  await save(other, 'add cantină/meniu\ntext: Luni supă.');
  assert.match(await other('jarvis meniu', 'guest'), /^Cantină: meniu\nLuni supă\./);
  for (const text of ['ce pot face cu tine?', 'ce pot să fac ca admin?', 'ce pot face?']) assert.match(await other(`jarvis ${text}`, 'guest'), /^Sunt Jarvis, un bot\./, text);
  assert.match(await other('jarvis ce pot face pe 14 ianuarie?', 'guest'), /^Nu am nimic salvat pentru 14 ianuarie/); // about that day, and not about Jarvis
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
