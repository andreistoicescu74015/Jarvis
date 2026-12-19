import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/core/parse.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createApp } from '../src/core/app.js';
import { createTestAdapter } from './helpers.js';
import { toPlain } from '../src/core/format.js';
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
  assert.match(sent[0].text, /- help: List available commands\./);
});

test('dispatch: unknown command returns a hint', async () => {
  const sent = await run('jarvis frobnicate');
  assert.match(sent[0].text, /Unknown command frobnicate/);
});

test('dispatch: a mistyped command is suggested (corrected line), never auto-run', async () => {
  const sent = await run('jarvis pingg');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Did you mean .*jarvis ping.*Type it to run/);
  assert.doesNotMatch(sent[0].text, /pong/); // a suggestion, not an execution
});

test('dispatch: a mistyped command keeps the original arguments in the suggestion', async () => {
  const sent = await run('jarvis halp me now'); // halp -> help, args preserved
  assert.match(sent[0].text, /Did you mean .*jarvis help me now/);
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
  const needs = { name: 'needs', summary: 'needs lifecycle', requires: ['lifecycle'], run: () => 'ran' };
  const without = createDispatcher(createRegistry([needs]));
  assert.match(await without({ text: 'jarvis needs', sender: 'x' }), /can't do that here/i);
  const withCap = createDispatcher(createRegistry([needs]), { lifecycle: {} });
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

test('dispatch: a sentence gets the nudge; only a lone word is reported as an unknown command', async () => {
  // "jarvis cat e ceasul" naming `cat` an unknown command reads as nonsense - the user did not try
  // to run `cat`. A single word, though, really is an attempted command.
  const handle = createDispatcher(createRegistry([ping]));
  const sentence = await handle({ text: 'jarvis cat e ceasul', sender: 'u', level: 'private', chatId: 'dm' });
  assert.match(toPlain(sentence), /didn't catch a command in that/i);
  assert.doesNotMatch(toPlain(sentence), /Unknown command/);
  const oneWord = await handle({ text: 'jarvis frobnicate', sender: 'u', level: 'private', chatId: 'dm' });
  assert.match(toPlain(oneWord), /Unknown command frobnicate/);
});

test('dispatch: it answers in every chat a message reaches it from, with no setup', async () => {
  const handle = createDispatcher(createRegistry([ping]));
  for (const chatId of ['g1@g.us', 'g2@g.us']) assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'group', chatId }), 'pong');
  assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'private', chatId: 'u' }), 'pong');
});
