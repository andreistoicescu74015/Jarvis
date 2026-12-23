import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { createRegistry } from '../src/core/registry.js';

test('commands manifest: builds a valid registry of unique, named commands', () => {
  const registry = createRegistry(commands); // throws on a bad/duplicate command
  for (const c of commands) assert.equal(registry.get(c.name), c);
});

test('commands manifest: everyone reads, admins manage the information, the owner controls the bot', () => {
  // Adding a command changes this list on purpose: who may run it is a decision, not a default.
  const open = commands.filter((c) => !c.scope).map((c) => c.name);
  const admin = commands.filter((c) => c.scope?.admin).map((c) => c.name);
  const owner = commands.filter((c) => c.scope?.owner).map((c) => c.name);
  assert.deepEqual(open, ['whoami', 'ping', 'help']);
  assert.deepEqual(admin, ['save', 'yes', 'no', 'undo', 'list', 'weeks', 'status', 'admin']);
  assert.deepEqual(owner, ['reset', 'restart', 'logout', 'shutdown']);
});

const detailsOf = (c) => (typeof c.details === 'function' ? [{ kb: {} }, { kb: { draft: async () => ({}) } }].flatMap((ctx) => c.details(ctx)) : c.details);

test('commands manifest: every command documents itself, in English and in Romanian', () => {
  // `help <command>` is the manual in the chat, and the only one in Romanian.
  for (const c of commands) {
    assert.equal(c.summary.length, 2, `${c.name} needs a summary in both languages`);
    assert.equal(detailsOf(c).length % 2, 0, `${c.name} needs details in both languages`);
    for (const text of [...c.summary, ...detailsOf(c)]) assert.match(text, /[.?!]$|https:\/\/\S+$/, c.name);
  }
});

// A manual page is rendered WITHOUT escaping, so it can carry its own formatting. The flip side is
// that a literal *, _, ~ or backtick left in one becomes a live WhatsApp marker for the reader:
// a plain JARVIS_PROFILE_NAME comes out with PROFILE in italics. Inside a monospace span WhatsApp
// applies no other formatting, so a marker there is safe - and that is where such names belong.
// The sentinels are built from char codes so this file stays plain ASCII, like the rest of the repo.
const CODE = String.fromCharCode(5); // what format.js `code(...)` wraps its text in
const MONO = String.fromCharCode(4); // and `mono(...)`
const SENTINELS = new RegExp(`[${String.fromCharCode(1)}-${String.fromCharCode(5)}]`, 'g');
const plainPartOf = (details) =>
  details
    .replace(new RegExp(`${CODE}[^${CODE}]*${CODE}`, 'g'), '')
    .replace(new RegExp(`${MONO}[^${MONO}]*${MONO}`, 'g'), '')
    .replace(SENTINELS, ''); // bold/italic sentinels are our markup, not markers the reader sees

test('commands manifest: no manual page leaves a live WhatsApp marker in plain text', () => {
  for (const c of commands) {
    const offenders = [...c.summary, ...detailsOf(c)].flatMap((text) => plainPartOf(text).split(/\s+/)).filter((w) => /[*_~`]/.test(w));
    assert.deepEqual(offenders, [], `${c.name}: wrap these in code() so they render literally - ${offenders.join(' ')}`);
  }
});
