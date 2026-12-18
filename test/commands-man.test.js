import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import man from '../src/commands/man.js';
import ping from '../src/commands/ping.js';
import shutdown from '../src/commands/shutdown.js';
import announce from '../src/commands/announce.js';
import { toPlain } from '../src/core/format.js';

const dispatch = createDispatcher(createRegistry([man, ping, shutdown, announce]));
const handle = async (msg) => toPlain(await dispatch(msg)); // render like an adapter, for assertions

test('man: shows a command summary, usage, and audience', async () => {
  const out = await handle({ text: 'jarvis man ping', sender: 'x' });
  assert.match(out, /^ping - /m);
  assert.match(out, /Who: anyone/);
});

test('man: reports who may run a command from its scope', async () => {
  assert.match(await handle({ text: 'jarvis man announce', sender: 'x' }), /Who: admins only/);
  assert.match(await handle({ text: 'jarvis man shutdown', sender: 'x' }), /Who: the owner only/);
});

test('man: includes the long-form man text when present', async () => {
  const out = await handle({ text: 'jarvis man announce', sender: 'x' });
  assert.match(out, /saves it only after you answer/); // from the man text of announce
});

test('man: documents itself (man is help-adjacent, available to anyone)', async () => {
  const out = await handle({ text: 'jarvis man man', sender: 'x' });
  assert.match(out, /man - Show detailed help/);
});

test('man: unknown command and the no-argument usage hint', async () => {
  assert.match(await handle({ text: 'jarvis man nope', sender: 'x' }), /No such command: nope/);
  assert.match(await handle({ text: 'jarvis man', sender: 'x' }), /Usage: jarvis man/);
});
