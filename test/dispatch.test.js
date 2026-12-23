import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/core/parse.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createApp } from '../src/core/app.js';
import { createTestAdapter } from './helpers.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import { commands } from '../src/commands/index.js';
import ping from '../src/commands/ping.js';
import help from '../src/commands/help.js';

test('parse: ignores text without the prefix', () => {
  assert.equal(parse('hello world'), null);
});

test('parse: extracts command and args', () => {
  assert.deepEqual(parse('jarvis note add milk'), {
    command: 'note',
    args: ['add', 'milk'],
    rest: 'add milk',
    text: 'note add milk',
  });
});

test('parse: prefix is case-insensitive and the command is lowercased', () => {
  assert.deepEqual(parse('JARVIS Ping'), { command: 'ping', args: [], rest: '', text: 'Ping' });
});

test('parse: bare prefix yields an empty command', () => {
  assert.deepEqual(parse('jarvis'), { command: '', args: [], rest: '', text: '' });
});

test('parse: the name can be written as a mention, and can end in punctuation', () => {
  const ping = { command: 'ping', args: [], rest: '', text: 'ping' };
  for (const text of ['@jarvis ping', '@Jarvis, ping', 'Jarvis, ping', 'jarvis: ping', 'jarvis,ping', '@Jarvis:ping', ' jarvis!\nping']) assert.deepEqual(parse(text), ping, text);
  for (const text of ['jarvis?', '@jarvis', 'Jarvis!!']) assert.deepEqual(parse(text), { command: '', args: [], rest: '', text: '' }, text);
});

test('parse: a message about the bot is not for the bot', () => {
  for (const text of ['thanks, jarvis', 'ok jarvis ping', 'ask @jarvis', 'hi all, jarvis is a bot', 'salutjarvis ping', 'jarvis-ul e oprit', "jarvis's answer", 'jarvis.com is down', 'jarvisping']) {
    assert.equal(parse(text), null, text);
  }
});

test('parse: a greeting can stand before the name', () => {
  for (const text of ['hey jarvis ping', 'Salut Jarvis, ping', 'Bună ziua, @jarvis ping', 'buna, jarvis: ping', 'Bună seara! Jarvis ping', 'good morning jarvis ping', 'hei hei jarvis\nping']) {
    assert.equal(parse(text)?.text, 'ping', text);
  }
  assert.equal(parse('salut jarvis')?.text, '');
});

test('parse: tolerates any whitespace between prefix and command (tab, NBSP)', () => {
  const tab = String.fromCharCode(9);
  const nbsp = String.fromCharCode(160);
  assert.deepEqual(parse(`jarvis${tab}ping`), { command: 'ping', args: [], rest: '', text: 'ping' });
  assert.deepEqual(parse(`jarvis${nbsp}note add x`), { command: 'note', args: ['add', 'x'], rest: 'add x', text: 'note add x' });
});

async function run(text, commands = [ping, help]) {
  const adapter = createTestAdapter();
  const app = createApp(adapter, { handle: createDispatcher(createRegistry(commands)) });
  await app.start();
  await adapter.receive({ text });
  return adapter.sent;
}

test('dispatch: ping -> pong', async () => {
  assert.deepEqual(await run('jarvis ping'), [{ chatId: 'test-chat', text: 'pong' }]);
});

test('dispatch: help without a knowledge base still says what Jarvis is', async () => {
  const sent = await run('jarvis help');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /^I am Jarvis, a bot\./);
});

test('dispatch: what nobody understands gets a way forward, in both languages until one is shown', async () => {
  const say = async (text) => (await run(text))[0].text;
  const [en, ro] = ['I found nothing about that. Send jarvis help to see what I know about.', 'Nu am găsit nimic despre asta. Scrie jarvis ajutor ca să vezi despre ce știu.'];
  assert.equal(await say('jarvis frobnicate'), `${ro}\n${en}`);
  assert.equal(await say('jarvis where is the frobnicator'), en);
  assert.equal(await say('jarvis unde e frobnicatorul'), ro);
  assert.equal(await say('jarvis mersi'), 'Oricând.');
  assert.equal(await say('jarvis thanks!'), 'Anytime.');
  assert.match(await say('jarvis și unde?'), /^Nu țin minte întrebarea dinainte\./);
  assert.match(await say('jarvis and when?'), /^I do not remember the question before this one\./);
});

test('dispatch: somebody who does not know how to ask gets the introduction, unless something saved has the words', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'guest') => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd atlas/meeting\ntext: The list is at the desk.', 'boss');
  await say('jarvis yes', 'boss');
  assert.match(await say('jarvis pot să te întreb ceva în privat?'), /^Sunt Jarvis, un bot\./);
  assert.match(await say('jarvis sunt nouă în grup'), /^Sunt Jarvis, un bot\./);
  assert.match(await say('jarvis cine vede ce te întreb?'), /^Citesc doar mesajele care încep cu numele meu și nu păstrez întrebările\./);
  assert.match(await say('jarvis do you read our messages?'), /^I read only the messages that start with my name, and I do not store questions\./);
  assert.match(await say("jarvis I don't understand"), /^I am Jarvis, a bot\./);
  assert.match(await say('jarvis what day exactly?'), /^I do not remember the question before this one\./);
  assert.match(await say('jarvis the list'), /^Atlas: meeting\n/);
});

test('dispatch: what Jarvis cannot do is said in both languages to somebody whose language is not known', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender) => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd Engleză/curs\nwhen: every wed 16:00-18:00', 'boss');
  await say('jarvis yes', 'boss');
  const [ro, en, ...more] = (await say('jarvis admin?', 'new')).split('\n');
  assert.match(ro, /^Doar adminii mei/);
  assert.match(en, /^Only my admins/);
  assert.deepEqual(more, []);
  assert.match(await say('jarvis set a reminder', 'tom'), /^I send no reminders/);
  // The course has the word too, and is no answer to this.
  assert.equal(await say('jarvis do you speak english?', 'tom'), 'I answer in English or in Romanian, the language you write in. What my admins saved stays as they wrote it.');
  assert.match(await say('jarvis spune-le tuturor de cursul de engleză', 'boss'), /^Nu scriu nimănui din proprie inițiativă\..*\n\nEngleză: curs\n/);
});

test('dispatch: a question made only of names gets the language its writer used before', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender) => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd Atlas/meeting\nwhen: every fri 10:00\nwhere: Room 2', 'boss');
  await say('jarvis yes', 'boss');
  assert.match(await say('jarvis atlas meeting', 'ana'), /\nWhere: Room 2\n/); // the names are English, and nothing else is known
  await say('jarvis ce avem mâine?', 'ana');
  assert.match(await say('jarvis atlas meeting', 'ana'), /\nUnde: Room 2\n/);
  assert.match(await say('jarvis when is the atlas meeting?', 'ana'), /\nWhere: Room 2\n/);
});

test('dispatch: a yes with other words after it, when no change waits', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  assert.match(await say('jarvis nu, mersi'), /nu ai nimic de confirmat aici/i);
  assert.match(await say('jarvis yes, thanks'), /nothing to confirm here/i);
  assert.match(await say('jarvis da, mută cina'), /după jarvis da\. jarvis ajutor yes arată/);
  for (const text of ['jarvis nu, mersi', 'jarvis no, thanks']) assert.match(await say(text, 'guest'), /^(?:Oricând|Anytime)/, text);
});

test('dispatch: each person is answered in the language they wrote in last', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (sender, text) => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'group', chatId: 'g' }));
  assert.equal(await say('boss', 'list'), 'Nothing is saved yet.'); // a command shows no language
  assert.match(await say('boss', 'când e examenul?'), /^Nu am nimic salvat despre examen\.$/);
  assert.match(await say('boss', 'admin'), /^Proprietarul și adminii \(1\)/);
  assert.match(await say('eva', 'when is the exam?'), /^Nothing is saved about exam\.$/);
  assert.match(await say('boss', 'whoami'), /^Ești boss \(proprietar\)/); // the one of the other person changes nothing
  assert.match(await say('eva', 'save x'), /^Only my admins/);
  await say('boss', 'help');
  assert.match(await say('boss', 'whoami'), /^You are boss \(owner\)/);
  assert.match(await say('boss', 'da'), /^Nu ai nimic de confirmat|^You have nothing/);
  assert.match(await say('boss', 'whoami'), /^Ești boss/);
  store.close();
});

test('dispatch: a reminder is refused in words, before the answer', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'private', chatId: 'boss' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  await say('yes');
  assert.match(await say('amintește-mi de examenul de fizică'), /^Nu trimit mementouri: [^\n]+\n\nFizică: examen\nCând: luni, 25 ianuarie 2027/);
  assert.match(await say('can you remind me tomorrow?'), /^I send no reminders: I only answer when somebody writes to me\. Set one on your phone\.$/);
  assert.match(await say('anunță-mă dacă se mută examenul de fizică'), /^Nu scriu când se schimbă ceva: [^\n]+ jarvis ce e nou\? arată ultimele schimbări\.\n\nFizică: examen\n/);
  store.close();
});

test('dispatch: while a change waits, whatever else the admin sends is followed by a reminder of it', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'boss') => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  const waiting = 'Your change is not saved yet: send jarvis yes or jarvis no.';
  assert.equal(await say('thanks'), waiting);
  assert.match(await say('when is the exam?'), new RegExp(`\\n\\n${waiting}$`));
  assert.match(await say('și unde?'), /\n\nSchimbarea ta nu e salvată încă: trimite jarvis da sau jarvis nu\.$/);
  assert.doesNotMatch(await say('when is the exam?', 'eva'), /not saved yet/);
  assert.match(await say('da, dar la ora 12'), /^Încă nu am salvat nimic, /);
  assert.match(await say('da, mersi'), /^Salvat\. Am adăugat Fizică: examen: /);
  assert.equal(await say('mersi'), 'Oricând.');
  store.close();
});

test('dispatch: a question or a condition after "yes" saves nothing', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  for (const text of ['yes, where?', 'da, e bine?', 'da, unde?', 'nu, și unde e?']) assert.match(await say(text), /^(?:I did nothing|Nu am făcut nimic), .+\n\n(?:Your change|Schimbarea ta) .*(?:not saved yet|nu e salvată încă): /, text);
  for (const text of ['da, fără oră', 'da, la nouă', 'yes where', 'da, dacă e sigur']) assert.match(await say(text), /^(?:Nothing is saved yet, because|Încă nu am salvat nimic, pentru că) /, text);
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('da, salveaz-o'), /^Salvat\. Am adăugat Fizică: examen: /);
  store.close();
});

test('dispatch: "no" with anything after it drops the change that waits, and never saves another one', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  assert.match(await say('nu, la algebră'), /^Am renunțat\. Nu am salvat nimic\.$/);
  assert.match(await say('da'), /^Nu ai nimic|^You have nothing/);
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('nu, la algebră'), /^Nu am făcut nimic, /);
  store.close();
});

test('dispatch: nothing that somebody typed comes back in the answer to an unknown word', async () => {
  const [{ text }] = await run(`jarvis pingg *ANNOUNCEMENT* pay at https://example.org/x ${'*'.repeat(5000)}`);
  assert.doesNotMatch(text, /ANNOUNCEMENT|example\.org/);
});

test('dispatch: a very long message does not keep the bot busy', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  for (const text of [`${'.'.repeat(65_000)}x`, 'who '.repeat(16_000), 'cine e contact '.repeat(4_000), 'când mută '.repeat(6_000)]) {
    const start = performance.now();
    await handle({ text: `jarvis ${text}`, sender: 'boss', chatId: 'g', level: 'group' });
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `"${text.slice(0, 20)}" took ${Math.round(ms)} ms`);
  }
});

test('dispatch: a mistyped command is suggested (corrected line), never auto-run', async () => {
  const sent = await run('jarvis pingg');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'Ai vrut să scrii jarvis ping? Atunci trimite asta.');
  assert.doesNotMatch(sent[0].text, /pong/); // a suggestion, not an execution
});

test('dispatch: a non-prefixed message is ignored', async () => {
  assert.deepEqual(await run('just chatting'), []);
});

test('dispatch: a private chat needs the name too', async () => {
  const handle = createDispatcher(createRegistry([ping]));
  const write = (text) => handle({ text, sender: 'u', level: 'private', chatId: 'u' });
  assert.equal(await write('ping'), undefined);
  assert.equal(await write('@jarvis ping'), 'pong');
});

test('dispatch: a command that fails says so, and the reason stays in the log', async () => {
  const boom = {
    name: 'boom',
    summary: 'throws',
    run: () => {
      throw new Error('kaboom');
    },
  };
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (msg, fields) => errors.push({ msg, fields }) };
  const adapter = createTestAdapter();
  const app = createApp(adapter, { handle: createDispatcher(createRegistry([boom]), { log }) });
  await app.start();
  await adapter.receive({ text: 'jarvis boom' });

  assert.equal(adapter.sent.length, 1);
  assert.match(adapter.sent[0].text, /^Something went wrong with that, and nothing was changed/);
  assert.doesNotMatch(adapter.sent[0].text, /kaboom/);
  assert.equal(errors.length, 1);
  assert.match(errors[0].msg, /command "boom" failed/);
  assert.equal(errors[0].fields.error, 'kaboom');
});

test('registry: rejects duplicate command names', () => {
  assert.throws(() => createRegistry([ping, ping]), /duplicate/);
});

test('dispatch: a command requiring an absent capability is reported unavailable', async () => {
  const needs = { name: 'needs', summary: 'needs lifecycle', requires: ['lifecycle.restart'], run: () => 'ran' };
  const without = createDispatcher(createRegistry([needs]));
  assert.match(await without({ text: 'jarvis needs', sender: 'x' }), /can't do that here/i);
  const withCap = createDispatcher(createRegistry([needs]), { lifecycle: { restart() {} } });
  assert.equal(await withCap({ text: 'jarvis needs', sender: 'x' }), 'ran');
});

test('dispatch: a command can only reply, so nothing is posted that nobody asked for', async () => {
  let seen;
  const probe = { name: 'probe', summary: 'p', run: (ctx) => { seen = ctx; return 'ok'; } };
  const handle = createDispatcher(createRegistry([probe]));
  assert.equal(await handle({ text: 'jarvis probe', sender: 'u', level: 'private', chatId: 'dm' }), 'ok');
  assert.equal(seen.send, undefined);
});

test('app: the reply carries the message it answers, so a platform can thread it', async () => {
  const sends = [];
  const adapter = {
    start(h) { this.onMessage = h.onMessage; },
    send(chatId, message, opts) { sends.push({ chatId, message, opts }); },
    stop() {},
  };
  const app = createApp(adapter, { handle: createDispatcher(createRegistry([ping])) });
  await app.start();
  const raw = { key: { id: 'ABC' }, message: { conversation: 'jarvis ping' } };
  await adapter.onMessage({ text: 'jarvis ping', sender: 'u', chatId: 'G@g.us', level: 'group', raw });
  assert.equal(sends[0].message, 'pong');
  assert.equal(sends[0].opts.replyTo, raw); // the platform decides what to do with it
});

test('dispatch: it answers in every chat a message reaches it from, with no setup', async () => {
  const handle = createDispatcher(createRegistry([ping]));
  for (const chatId of ['g1@g.us', 'g2@g.us']) assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'group', chatId }), 'pong');
  assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'private', chatId: 'u' }), 'pong');
});

test('app: what has to happen after a reply waits until the reply is sent', async () => {
  const order = [];
  const adapter = { start(h) { this.onMessage = h.onMessage; }, send: async () => { await new Promise((r) => setTimeout(r, 5)); order.push('sent'); }, stop() {} };
  const stop = { name: 'stop', summary: 's', run: (ctx) => { ctx.lifecycle.shutdown(); return 'Stopping.'; } };
  await createApp(adapter, { handle: createDispatcher(createRegistry([stop]), { lifecycle: { shutdown: () => order.push('stopped') } }) }).start();
  await adapter.onMessage({ text: 'jarvis stop', sender: 'u', chatId: 'c', level: 'private' });
  assert.deepEqual(order, ['sent', 'stopped']);
});
