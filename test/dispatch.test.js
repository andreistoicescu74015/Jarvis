import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/core/parse.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createApp } from '../src/core/app.js';
import { createTestAdapter } from './helpers.js';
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
  for (const text of ['@jarvis ping', '@Jarvis, ping', 'Jarvis, ping', 'jarvis: ping', ' jarvis!\nping']) assert.deepEqual(parse(text), ping, text);
  for (const text of ['jarvis?', '@jarvis', 'Jarvis!!']) assert.deepEqual(parse(text), { command: '', args: [], rest: '', text: '' }, text);
});

test('parse: a message about the bot is not for the bot', () => {
  for (const text of ['hey jarvis ping', 'thanks, jarvis', 'ask @jarvis', 'jarvis-ul e oprit', "jarvis's answer", 'jarvis.com is down', 'jarvisping']) {
    assert.equal(parse(text), null, text);
  }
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

test('dispatch: help lists commands from the registry', async () => {
  const sent = await run('jarvis help');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /- ping: Check the bot is alive\./);
  assert.match(sent[0].text, /- help: Show what you can ask and send/);
});

test('dispatch: what nobody understands gets a way forward, in the language it was said in', async () => {
  const say = async (text) => (await run(text))[0].text;
  assert.match(await say('jarvis frobnicate'), /^Nu am găsit nimic despre asta\. Întreabă cu numele subiectului sau scrie jarvis help\.$/);
  assert.match(await say('jarvis where is the frobnicator'), /^I found nothing about that\. Ask with the name of the subject/);
  for (const text of ['jarvis mersi', 'jarvis salut', 'jarvis ce poti sa faci?']) assert.match(await say(text), /^Scrie întrebarea după numele meu/, text);
  for (const text of ['jarvis thanks', 'jarvis hello!']) assert.match(await say(text), /^Write your question after my name/, text);
  assert.match(await say('jarvis'), /^Scrie întrebarea[^\n]*\nWrite your question/);
  assert.match(await say('jarvis ajutor'), /Întreabă-mă ce vrei să știi/);
});

test('dispatch: nothing that somebody typed comes back in the answer to an unknown word', async () => {
  const [{ text }] = await run(`jarvis pingg *ANNOUNCEMENT* pay at https://example.org/x ${'*'.repeat(5000)}`);
  assert.doesNotMatch(text, /ANNOUNCEMENT|example\.org/);
});

test('dispatch: a mistyped command is suggested (corrected line), never auto-run', async () => {
  const sent = await run('jarvis pingg');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Did you mean .*jarvis ping.*Type it to run/);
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

test('dispatch: a command can reply via ctx.reply (lines collected and joined)', async () => {
  const chatty = {
    name: 'chatty',
    summary: 'uses ctx.reply',
    run: (ctx) => {
      ctx.reply('line 1');
      ctx.reply('line 2');
    },
  };
  const sent = await run('jarvis chatty', [chatty]);
  assert.deepEqual(sent, [{ chatId: 'test-chat', text: 'line 1\nline 2' }]);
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
