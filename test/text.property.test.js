/**
 * Properties of the command parser and of the reply markup, checked on generated input.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { b, code, esc, toPlain, toWhatsApp } from '../src/core/format.js';
import { parse } from '../src/core/parse.js';

/** Check a predicate on generated values. A failure prints the seed and the smallest failing value. */
const holds = (numRuns, ...args) => fc.assert(fc.property(...args), { numRuns });

// --- markup ---

const ZWSP = '\u200b';
const SENTINELS = ['\x01', '\x02', '\x03', '\x04', '\x05'];
const MARKERS = ['*', '_', '~', '`', '```'];

const userText = fc.string({
  unit: fc.oneof(fc.constantFrom(...SENTINELS, ...MARKERS, ' ', '\n', 'https://', 'http:', '/'), fc.string({ unit: 'binary', minLength: 1, maxLength: 1 })),
  maxLength: 20,
});
const link = fc
  .tuple(
    fc.constantFrom('https://', 'http://', 'HTTPS://'),
    fc.string({ unit: fc.constantFrom('a', 'B', '7', '.', '/', '_', '~', '-', '?', '=', '&', '%', '#', '(', ')', 'ă'), minLength: 1, maxLength: 20 }),
  )
  .map((parts) => parts.join(''));

test('esc: user text adds no markup, whatever is in it', () =>
  holds(1000, userText, (text) => {
    const safe = esc(text);
    for (const char of SENTINELS) assert.ok(!safe.includes(char));
    assert.equal(toWhatsApp(safe), safe);
    assert.equal(toWhatsApp(`${b(safe)} ${code('x')}`), `*${safe}* \`x\``);
    assert.equal(toPlain(b(safe)), [...text].filter((char) => ![...SENTINELS, ZWSP].includes(char)).join(''));
  }));

test('esc: breaks every marker outside a link and leaves every link as it was typed', () => {
  const word = fc.string({ unit: fc.constantFrom('a', 'ț', '7', '.', ...MARKERS), maxLength: 6 });
  const part = fc.oneof(link.map((text) => ({ text, isLink: true })), word.map((text) => ({ text, isLink: false })));
  return holds(1000, fc.array(part, { maxLength: 6 }), (parts) => {
    const written = esc(parts.map((p) => p.text).join(' ')).split(' ');
    for (const [i, { text, isLink }] of parts.entries()) {
      assert.equal(written[i], isLink ? text : text.replace(/[*_~`]/g, (marker) => marker + ZWSP));
    }
  });
});

// --- commands ---

const space = fc.constantFrom(' ', '  ', '\t', '\n', '\u00a0', ' \n ');
const word = fc.string({ unit: fc.constantFrom('a', 'Z', 'ș', '7', '-', '#', '/', ':', '@', '\u{1f600}', 'İ'), minLength: 1, maxLength: 6 });
const call = fc.tuple(fc.array(fc.tuple(word, space), { minLength: 1, maxLength: 5 }), fc.option(space, { nil: '' }));
const prefix = fc.constantFrom('jarvis', 'Jarvis', '!', 'bot', 'știri');

test('parse: the prefix in any case, then the command, its arguments and the rest', () =>
  holds(1000, call, prefix, fc.boolean(), space, ([pairs, lead], prefix, upper, gap) => {
    const body = pairs.map((pair) => pair.join('')).join('');
    const words = pairs.map(([w]) => w);
    const expected = { command: words[0].toLowerCase(), args: words.slice(1), rest: body.trim().slice(words[0].length).trim() };
    const typed = upper ? prefix.toUpperCase() : prefix;
    assert.deepEqual(parse(`${lead}${typed}${gap}${body}`, prefix), expected);
    // After a mention, the prefix is already gone and the text is the bare command.
    assert.deepEqual(parse(`${lead}${body}`, prefix, { addressed: true }), expected);
    assert.equal(parse(`${lead}${body}`, prefix), null);
  }));

test('parse: a word that only starts with the prefix does not address the bot', () =>
  holds(500, prefix, word, (prefix, more) => {
    assert.equal(parse(`${prefix}${more}`, prefix), null);
    assert.deepEqual(parse(prefix, prefix), { command: '', args: [], rest: '' });
  }));
