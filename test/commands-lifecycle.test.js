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

  test(`${key}: not offered where the platform cannot do it, and never run by a sentence`, async () => {
    const ran = [];
    const ask = async (text, lifecycle) => {
      const msg = { text, sender: 'boss' };
      const reply = await createDispatcher(createRegistry([cmd]), { owner: 'boss', lifecycle })(msg);
      await msg.after?.();
      return reply;
    };
    assert.match(await ask(`jarvis ${key}`, {}), /can't do that here/);
    assert.match(await ask(`jarvis ${key} page link?`, { [key]: () => ran.push(key) }), /does not go with those words/);
    assert.deepEqual(ran, []);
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
  const msg = { text: 'jarvis shutdown', sender: 'boss' };
  const reply = await handle(msg);
  assert.equal(called, 0); // the answer goes out first
  await msg.after();
  assert.equal(called, 1);
  assert.match(reply, /Stopping/);

  for (const sender of ['ana', 'rando']) {
    assert.match(await handle({ text: 'jarvis shutdown', sender }), /Not allowed: only the owner can do that/, sender);
  }
  assert.equal(called, 1);
  store.close();
});
