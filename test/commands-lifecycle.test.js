import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
import { createStore } from '../src/store/index.js';
import shutdown from '../src/commands/shutdown.js';
import restart from '../src/commands/restart.js';
import logout from '../src/commands/logout.js';

const commands = [
  [shutdown, 'shutdown'],
  [restart, 'restart'],
  [logout, 'logout'],
];

for (const [cmd, key] of commands) {
  test(`${key}: is for the owner and triggers ctx.lifecycle.${key}`, () => {
    assert.deepEqual(cmd.scope, { owner: true });
    let called = 0;
    const reply = cmd.run({ lifecycle: { [key]: () => { called += 1; } } });
    assert.equal(called, 1);
    assert.ok(typeof reply === 'string' && reply.length > 0);
  });

  test(`${key}: replies gracefully when the capability is absent`, () => {
    assert.match(cmd.run({}), /not (available|supported)/i);
  });
}

test('lifecycle: the dispatcher injects ctx.lifecycle and lets only the owner use it', async () => {
  let called = 0;
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const handle = createDispatcher(createRegistry([shutdown]), {
    owner: 'boss',
    store,
    lifecycle: { shutdown: () => { called += 1; } },
  });
  const reply = await handle({ text: 'jarvis shutdown', sender: 'boss' });
  assert.equal(called, 1);
  assert.match(reply, /shut/i);

  for (const sender of ['ana', 'rando']) {
    assert.match(await handle({ text: 'jarvis shutdown', sender }), /Not allowed: only the owner can do that/, sender);
  }
  assert.equal(called, 1);
  store.close();
});
