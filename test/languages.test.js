// Jarvis answers in the language somebody writes in. The same conversation is held in English and in Romanian: a word that
// is in both, outside the messages it tells people to send, is a word both languages have, or a text without a translation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { createAdmins } from '../src/core/admins.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toWhatsApp } from '../src/core/format.js';
import { parse } from '../src/core/parse.js';
import { createRegistry } from '../src/core/registry.js';
import { createStore } from '../src/store/index.js';

// Who writes, and the message in English and in Romanian. One text stands for both. What is saved has no words of either.
const TALK = [
  ['guest', 'hello', 'bună'],
  ['guest', ''],
  ['guest', 'help', 'ajutor'],
  ['guest', 'thanks', 'mersi'],
  ['guest', 'and where?', 'și unde?'],
  ['guest', 'when is the zeta?', 'când e zeta?'],
  ['guest', 'who are the admins?', 'cine sunt adminii?'],
  ['guest', 'remind me tomorrow about zeta', 'amintește-mi mâine de zeta'],
  ['guest', 'tell everybody about zeta', 'spune-le tuturor de zeta'],
  ['guest', 'do you speak English?', 'vorbești română?'],
  ['guest', 'the date of zeta is wrong', 'data de la zeta e greșită'],
  ['guest', 'save zeta'],
  ['guest', 'list'],
  ['guest', 'restart'],
  ['guest', 'ping'],
  ['guest', 'whoami'],
  ['ana', 'hello', 'bună'],
  ['ana', 'help', 'ajutor'],
  ...commands.map((c) => ['ana', `help ${c.name}`, `ajutor ${c.name}`]),
  ['ana', 'help form', 'ajutor form'],
  ['ana', 'help nothing', 'ajutor nimic'],
  ['ana', 'whoami'],
  ['ana', 'whoami +40711111111'],
  ['ana', 'list'],
  ['ana', 'undo'],
  ['ana', 'yes', 'da'],
  ['ana', 'no', 'nu'],
  ['ana', 'weeks'],
  ['ana', 'weeks 05.10.2026 14 21.12-03.01'],
  ['ana', 'yes', 'da'],
  ['ana', 'weeks'],
  ['ana', 'save'],
  ['ana', 'save\nadd Zeta/kappa\nwhen: 20.01.2027 12:00\nwhere: Q1\nfor: 101, 102'],
  ['ana', 'list'],
  ['ana', 'yes', 'da'],
  ['ana', 'save\nadd Zeta/lambda\nkind: deadline\nwhen: 21.01.2027\npoints: 10\ncertainty: tentative\nuntil: 22.01.2027\n\nadd Omicron\nurl: Kappa = https://example.org/x\n\nadd Rho\nwhen: every fri 10:00-12:00 (101)\nwhen: week 13\nnote: Tau.'],
  ['ana', 'yes', 'da'],
  ['ana', 'save\nmove #1\nwhen: 25.01.2027 13:00\nwhere: Q2'],
  ['ana', 'no', 'nu'],
  ['ana', 'save\nmove #1\nwhen: 25.01.2027 13:00\nwhere: Q2'],
  ['ana', 'yes', 'da'],
  ['ana', 'save\nfix #2\npoints: 20\ncertainty: confirmed\nuntil: -\n\ncancel #3\nnote: Tau.\n\nretire #4'],
  ['ana', 'yes', 'da'],
  ['ana', 'undo'],
  ['ana', 'save\nalias Zeta\nto: Sigma, Upsilon\n\nlink Zeta\nto: Rho'],
  ['ana', 'yes', 'da'],
  ['ana', 'undo'],
  ['ana', 'undo'],
  ['ana', 'undo'],
  ['ana', 'save\nadd Zeta/lambda\nkind: deadline\nwhen: 21.01.2027\npoints: 10\ncertainty: tentative\n\nadd Omicron\nurl: Kappa = https://example.org/x\n\nadd Rho\nwhen: every fri 10:00-12:00 (101)\nwhen: week 13\nnote: Tau.'],
  ['ana', 'yes', 'da'],
  ['ana', 'list'],
  ['ana', 'list zeta'],
  ['ana', 'list omega'],
  ['ana', 'list #1'],
  ['ana', 'list #2'],
  ['ana', 'list #99'],
  ['ana', 'save\nadd Zeta/kappa\nwhen: 32.01.2027'],
  ['ana', 'save\nadd Zeta/kappa\nwhen: mon 20.01.2027'],
  ['ana', 'save\nadd Zeta/kappa\nwen: 20.01.2027'],
  ['ana', 'save\nadd Zeta/kappa'],
  ['ana', 'save\nadd Zeta/kappa\nwhere: Q1'],
  ['ana', 'save\nadd Zeta/kappa\nwhen: 20.01.2027\nwhen 21.01.2027'],
  ['ana', 'save\nmove Zeta/tau\nwhen: 20.01.2027'],
  ['ana', 'save\nmove #1\nwhen: 26.01.2027\nwas: 20.01.2027'],
  ['ana', 'save\nupdate #1'],
  ['ana', 'save\nadd Zeta/kappa\nwhen: week 40\nfor: abc\nurl: xyz\npoints: many\ncertainty: maybe\nkind: thing'],
  ['ana', 'save New: a zeta on 20 January.', 'save Nou: o zeta pe 20 ianuarie.'],
  ['ana', 'add Zeta/kappa\nwhen: 20.01.2027'],
  ['ana', 'how do I change zeta?', 'cum schimb zeta?'],
  ['ana', 'admin'],
  ['ana', 'status'],
  ['ana', 'status changes'],
  ['ana', 'reset all'],
  ['boss', 'hello', 'bună'],
  ['boss', 'help', 'ajutor'],
  ['boss', 'admin'],
  ['boss', 'admin add +40722222222'],
  ['boss', 'admin add +40722222222'],
  ['boss', 'admin remove +40722222222'],
  ['boss', 'admin remove +40722222222'],
  ['boss', 'admin add'],
  ['boss', 'status'],
  ['boss', 'status changes'],
  ['boss', 'shutdown'],
  ['boss', 'logout'],
  ['boss', 'reset'],
  ['boss', 'restart'],
  ['boss', 'reset all'],
  ['guest', 'zeta'],
  ['guest', 'what do you know about zeta?', 'ce știi despre zeta?'],
  ['guest', 'what deadlines are there?', 'ce termene sunt?'],
  ['guest', 'what is on in week 13?', 'ce avem în săptămâna 13?'],
  ['guest', 'what is on on 25 January?', 'ce avem pe 25 ianuarie?'],
  ['guest', 'what is on on 26 January?', 'ce avem pe 26 ianuarie?'],
  ['guest', 'what week is it?', 'ce săptămână e?'],
  ['guest', 'when is the omega of zeta?', 'când e omega de la zeta?'],
  ['guest', 'when is the omega?', 'când e omega?'],
  ['guest', 'who is zeta?', 'cine e zeta?'],
  ['guest', 'how much does zeta cost?', 'cât costă zeta?'],
  ['guest', 'link to omicron', 'linkul pentru omicron'],
  ['guest', 'what is new?', 'ce e nou?'],
  ['guest', 'help', 'ajutor'],
  ['guest', 'and when?', 'și când?'],
];

const byName = new Map(commands.map((c) => [c.name, c]));

/** Whether a message is a command, with words that it takes. */
function isCommand(message) {
  const { command, args } = parse(message);
  const known = byName.get({ da: 'yes', nu: 'no', ajutor: 'help' }[command] ?? command);
  return !!known && (known.takes?.(args, { commands, waits: true, isName: () => true }) ?? true);
}

/**
 * What Jarvis answers in the conversation, as WhatsApp gets it, and what it answers at that moment to each question that
 * it tells somebody to ask.
 *
 * @param {0|1} lang
 */
async function talk(t, lang) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const store = createStore();
  t.after(() => store.close());
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const lifecycle = Object.fromEntries(['shutdown', 'restart', 'wipe', 'logout'].map((name) => [name, () => {}]));
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, lifecycle, resolveUser: (typed) => typed.replaceAll(' ', '') });
  const say = async (text, sender) => toWhatsApp(await handle({ text, sender, level: 'private', chatId: sender }));
  const replies = [];
  const asked = [];
  for (const [sender, ...texts] of TALK) {
    const text = texts[lang] ?? texts[0];
    const reply = await say(`jarvis ${text}`, sender);
    assert.ok(reply, text);
    replies.push({ text, reply });
    for (const [, message] of reply.matchAll(/`(jarvis [^`]+)`/g)) if (!isCommand(message)) asked.push({ message, answer: await say(message, 'dan'), after: text });
  }
  t.mock.timers.reset();
  return { replies, asked };
}

/** The words of the replies without what can be typed, each with the message it was first seen after. */
function wordsOf(replies) {
  const words = new Map();
  for (const { text, reply } of replies) {
    if (/^list #\d+$/.test(text)) continue; // the versions of an entry are in the fixed form, which has one language
    const said = reply.replace(/```[\s\S]*?```|`[^`\n]*`|\*jarvis [^*\n]*\*|https?:\S+/g, '').toLowerCase();
    for (const word of said.match(/\p{L}+/gu) ?? []) if (!words.has(word)) words.set(word, text.split('\n')[0]);
  }
  return words;
}

test('replies: English and Romanian share only the words that both languages have', async (t) => {
  const [en, ro] = [wordsOf((await talk(t, 0)).replies), wordsOf((await talk(t, 1)).replies)];
  const known = new Set([
    ...'a admin am are bot chat container date docker enter id in jarvis link pong private qr server shift whatsapp'.split(' '), // "date" are data in Romanian
    ...'i în română english'.split(' '), // "spune-i", and the line that tells how to get the other language
    ...'ana boss guest zeta kappa lambda omicron rho tau sigma upsilon omega q'.split(' '), // who writes, and what is saved
  ]);
  const shared = [...en.keys()].filter((word) => ro.has(word) && !known.has(word)).sort();
  assert.deepEqual(shared.map((word) => `${word}: ${ro.get(word)}`), []);
});

test('replies: every question they tell people to ask has an answer', async (t) => {
  for (const lang of [0, 1]) {
    const { asked } = await talk(t, lang);
    assert.ok(asked.length > 8, `${asked.length}`);
    // Under a name without entries it says so, and how to ask about it all the same.
    const wrong = asked.filter(({ answer, after }) => /^(?:I did not understand|Nu am înțeles|I did nothing|Nu am făcut|Did you mean|Ai vrut)/m.test(answer) && after !== 'list omega');
    assert.deepEqual(wrong.map(({ message, after }) => `${after}: ${message}`), []);
  }
});
