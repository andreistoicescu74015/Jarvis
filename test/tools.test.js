import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { createRegistry } from '../src/core/registry.js';
import { toolCatalog, toCommandLine } from '../src/core/tools.js';

const reg = createRegistry(commands);
const get = (n) => reg.get(n);
const names = (cat) => cat.map((t) => t.function.name);

test('toCommandLine: the trailing variadic param carries a value with spaces', () => {
  assert.equal(toCommandLine(get('schedule'), { action: 'at', rest: '2030-01-01 09:00 la multi ani' }), 'schedule at 2030-01-01 09:00 la multi ani');
  assert.equal(toCommandLine(get('schedule'), { action: 'list' }), 'schedule list'); // still optional
});

test('toolCatalog: only includes commands the caller may run', () => {
  const admin = names(toolCatalog(commands, { isAdmin: true }));
  const anyone = names(toolCatalog(commands, { isAdmin: false }));
  assert.ok(admin.includes('status') && admin.includes('ping'));
  assert.ok(!admin.includes('shutdown'));
  assert.ok(names(toolCatalog(commands, { isAdmin: true, isOwner: true })).includes('shutdown'));
  assert.deepEqual(anyone, ['ping', 'help', 'man', 'whoami']);
});

test('toolCatalog: emits the OpenAI tool shape with the param schema (enum + required)', () => {
  const cat = toolCatalog(commands, { isAdmin: true });
  const schedule = cat.find((t) => t.function.name === 'schedule');
  assert.equal(schedule.type, 'function');
  assert.equal(schedule.function.parameters.type, 'object');
  assert.deepEqual(schedule.function.parameters.required, ['action']); // action is required
  assert.ok(schedule.function.parameters.properties.action.enum.includes('in')); // enum carried through
  assert.equal(schedule.function.parameters.additionalProperties, false);
});

test('toCommandLine: rebuilds the canonical command from a tool call', () => {
  assert.equal(toCommandLine(get('admin'), { action: 'add', person: '40712345678' }), 'admin add 40712345678');
  assert.equal(toCommandLine(get('schedule'), { action: 'in', rest: '2h buy milk' }), 'schedule in 2h buy milk'); // variadic keeps spaces
  assert.equal(toCommandLine(get('reset'), { scope: 'all' }), 'reset all');
});

test('toCommandLine: omits absent optional params; a bare command when none are given', () => {
  assert.equal(toCommandLine(get('admin'), {}), 'admin');
  // A later optional arg with an EARLIER one omitted must NOT slide into the earlier slot: stop at the gap.
  assert.equal(toCommandLine(get('admin'), { person: '40712345678' }), 'admin');
});

test('toCommandLine: throws on a missing required param; empty for an unknown command', () => {
  assert.throws(() => toCommandLine(get('schedule'), {}), /missing required/);
  assert.equal(toCommandLine(undefined, { x: 1 }), '');
});

test('toCommandLine: refuses a multi-word value in a NON-variadic slot (it would shift on re-parse)', () => {
  // Rebuilt and re-parsed, "Doe" would spill into the next positional slot and the command would run
  // with a different meaning than the echoed line - so the proposal is refused instead.
  assert.throws(() => toCommandLine(get('admin'), { action: 'add', person: 'John Doe' }), /single token/);
});
