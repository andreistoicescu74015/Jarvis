import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { createActivation } from '../src/core/activation.js';
import groups from '../src/commands/groups.js';
import { toPlain } from '../src/core/format.js';

test('groups: lists the known groups with ids, sorted by name', async () => {
  const listGroups = async () => [
    { id: '123-1@g.us', name: 'Study' },
    { id: '456-2@g.us', name: 'Friends' },
  ];
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], listGroups });
  const out = toPlain(await handle({ text: 'jarvis groups', sender: 'boss', level: 'private' }));
  assert.match(out, /Groups \(2\)/);
  assert.match(out, /- Friends 456-2@g\.us\n- Study 123-1@g\.us/); // alphabetical
});

test('groups: shows member counts when the platform reports them', async () => {
  const listGroups = async () => [
    { id: 'a@g.us', name: 'Alpha', size: 88 },
    { id: 'b@g.us', name: 'Beta' }, // no size reported
  ];
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], listGroups });
  const out = toPlain(await handle({ text: 'jarvis groups', sender: 'boss', level: 'private' }));
  assert.match(out, /Alpha a@g\.us \(88\)/); // count shown
  assert.match(out, /Beta b@g\.us(?:\n|$)/); // Beta has no count appended
});

test('groups: is admin-only', async () => {
  const handle = createDispatcher(createRegistry([groups]), {
    admins: ['boss'],
    listGroups: async () => [{ id: 'x@g.us', name: 'y' }],
  });
  assert.match(await handle({ text: 'jarvis groups', sender: 'rando', level: 'private' }), /Not allowed: admins only/);
});

test('groups: reports none when the platform exposes no groups (e.g. CLI)', async () => {
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'] }); // no listGroups injected
  assert.match(await handle({ text: 'jarvis groups', sender: 'boss', level: 'private' }), /No groups found/);
});

// --- activation: an admin authorizes a group ---
const twoGroups = async () => [
  { id: 'a@g.us', name: 'Alpha' },
  { id: 'b@g.us', name: 'Beta' },
];

test('groups: the list tags each group active/inactive when a store is configured', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: twoGroups });
  await handle({ text: 'jarvis groups activate b@g.us', sender: 'boss', level: 'private' });
  const out = toPlain(await handle({ text: 'jarvis groups', sender: 'boss', level: 'private' }));
  assert.match(out, /Alpha a@g\.us \(inactive\)/);
  assert.match(out, /Beta b@g\.us \(active\)/);
  store.close();
});

test('groups: an admin activates a group remotely by id, then deactivates it', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: twoGroups });

  const on = toPlain(await handle({ text: 'jarvis groups activate a@g.us', sender: 'boss', level: 'private' }));
  assert.match(on, /Activated Jarvis in Alpha/);
  assert.equal(createActivation(store).isActive('a@g.us'), true);

  const again = toPlain(await handle({ text: 'jarvis groups activate a@g.us', sender: 'boss', level: 'private' }));
  assert.match(again, /already active/);

  const off = toPlain(await handle({ text: 'jarvis groups deactivate a@g.us', sender: 'boss', level: 'private' }));
  assert.match(off, /Deactivated Jarvis in Alpha/);
  assert.equal(createActivation(store).isActive('a@g.us'), false);
  store.close();
});

test('groups: activate rejects an unknown id and needs an id from a private chat', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: twoGroups });

  const bad = toPlain(await handle({ text: 'jarvis groups activate z@g.us', sender: 'boss', level: 'private' }));
  assert.match(bad, /not in a group called/i);

  const noId = toPlain(await handle({ text: 'jarvis groups activate', sender: 'boss', level: 'private' }));
  assert.match(noId, /name it/i);
  store.close();
});

test('groups: a group can be named by NAME, so nobody has to retype a jid on a phone', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: twoGroups });
  const on = toPlain(await handle({ text: 'jarvis groups activate Beta', sender: 'boss', level: 'private' }));
  assert.match(on, /Activated Jarvis in Beta/);
  assert.equal(store.scoped('activation').has('b@g.us'), true); // the right group, resolved from its name
  // A distinctive part of the name is enough, and matching ignores case.
  const off = toPlain(await handle({ text: 'jarvis groups deactivate bet', sender: 'boss', level: 'private' }));
  assert.match(off, /Deactivated Jarvis in Beta/);
  store.close();
});

test('groups: a name that fits more than one group is refused, never guessed', async () => {
  // The same argument drives `deactivate`, which tears a group down - guessing here is not an option.
  const store = createStore({ path: ':memory:' });
  const many = async () => [
    { id: 'a@g.us', name: 'Proiect licenta' },
    { id: 'b@g.us', name: 'Proiect PA' },
  ];
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: many });
  const out = toPlain(await handle({ text: 'jarvis groups deactivate Proiect', sender: 'boss', level: 'private' }));
  assert.match(out, /fits 2 groups/);
  assert.match(out, /Proiect licenta/);
  assert.equal(store.scoped('activation').has('a@g.us'), false); // nothing was touched
  store.close();
});

test('groups: a name cannot be resolved while the group list is unreachable', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: async () => [] });
  const out = toPlain(await handle({ text: 'jarvis groups activate Beta', sender: 'boss', level: 'private' }));
  assert.match(out, /can't fetch the group list/i);
  // An id is refused too: nothing confirms it is a group, and `deactivate` would tear it down.
  createActivation(store).activate('b@g.us', 'boss');
  const off = toPlain(await handle({ text: 'jarvis groups deactivate b@g.us', sender: 'boss', level: 'private' }));
  assert.match(off, /can't fetch the group list/i);
  assert.equal(createActivation(store).isActive('b@g.us'), true);
  store.close();
});

test('groups: a long membership list is capped, saying how many it left out', async () => {
  const store = createStore({ path: ':memory:' });
  const lots = async () => Array.from({ length: 42 }, (_, n) => ({ id: `g${n}@g.us`, name: `Grup ${String(n).padStart(2, '0')}` }));
  const handle = createDispatcher(createRegistry([groups]), { admins: ['boss'], store, listGroups: lots });
  const out = toPlain(await handle({ text: 'jarvis groups', sender: 'boss', level: 'private' }));
  assert.match(out, /Showing 30 of 42/);
  assert.ok(out.split('\n').length < 36, 'the listing stays within one readable message');
  store.close();
});
