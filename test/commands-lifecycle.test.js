import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createAdmins } from '../src/core/admins.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import help from '../src/commands/help.js';
import save from '../src/commands/save.js';
import yes from '../src/commands/yes.js';
import shutdown from '../src/commands/shutdown.js';
import restart from '../src/commands/restart.js';
import logout from '../src/commands/logout.js';

const commands = [
  [shutdown, 'shutdown', 'jarvis shutdown now'],
  [restart, 'restart', 'jarvis restart'],
  [logout, 'logout', 'jarvis logout now'],
];

for (const [cmd, key, typed] of commands) {
  test(`${key}: is for the owner and triggers ctx.lifecycle.${key}, after the reply`, async () => {
    assert.deepEqual(cmd.scope, { owner: true });
    let called = 0;
    const handle = createDispatcher(createRegistry([cmd]), { owner: 'boss', lifecycle: { [key]: () => { called += 1; } } });
    const msg = { text: typed, sender: 'boss' };
    assert.match(await handle(msg), /^(?:Stopping|Restarting|Logging out)\. /);
    assert.equal(called, 0);
    await msg.after();
    assert.equal(called, 1);
  });

  if (typed.endsWith('now')) test(`${key}: alone it says what it does and does nothing`, async () => {
    const handle = createDispatcher(createRegistry([cmd]), { owner: 'boss', lifecycle: { [key]: () => assert.fail() } });
    const msg = { text: `jarvis ${key}`, sender: 'boss' };
    assert.ok(toPlain(await handle(msg)).includes(`Send ${typed} if you mean it.`));
    assert.equal(msg.after, undefined);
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
    assert.match(await ask(`jarvis ${key} the page?`, { [key]: () => ran.push(key) }), /^I did nothing, because I do not understand the words after/);
    assert.deepEqual(ran, []);
  });
}

test('restart: also with the word that the others need', async () => {
  let called = 0;
  const msg = { text: 'jarvis restart now', sender: 'boss' };
  assert.match(await createDispatcher(createRegistry([restart]), { owner: 'boss', lifecycle: { restart: () => { called += 1; } } })(msg), /^Restarting\. /);
  await msg.after();
  assert.equal(called, 1);
});

test('restart: a change that waits is gone afterwards, and both the help and the answer to "yes" say so', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const start = () => {
    const handle = createDispatcher(createRegistry([help, restart, save, yes]), { owner: 'boss', store, lifecycle: { restart() {} } });
    return async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss' }));
  };
  for (const [ask, told, agree, why] of [
    ['help restart', 'What is saved stays, but a change that waits for a yes has to be sent again.', 'yes', /^You have nothing to confirm here\. .+ or I restart\.$/],
    ['ajutor restart', 'Ce e salvat rămâne, dar o schimbare care așteaptă un da trebuie trimisă din nou.', 'da', /^Nu ai nimic de confirmat aici\. .+ sau până repornesc\.$/],
  ]) {
    const before = start();
    assert.ok((await before(ask)).includes(told), told);
    await before('save\nadd atlas/invoice\ntext: y');
    assert.match(await start()(agree), why);
  }
  assert.equal(store.kb.heads().length, 0);
});

test('lifecycle: the dispatcher injects ctx.lifecycle and lets only the owner use it', async () => {
  let called = 0;
  const store = createStore();
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const handle = createDispatcher(createRegistry([shutdown]), {
    owner: 'boss',
    store,
    lifecycle: { shutdown: () => { called += 1; } },
  });
  const msg = { text: 'jarvis shutdown now', sender: 'boss' };
  const reply = await handle(msg);
  assert.equal(called, 0); // the answer goes out first
  await msg.after();
  assert.equal(called, 1);
  assert.match(reply, /Stopping/);

  for (const sender of ['ana', 'rando']) {
    assert.match(await handle({ text: 'jarvis shutdown now', sender }), /^Only my owner can do that\.$/m, sender);
  }
  assert.equal(called, 1);
  store.close();
});
