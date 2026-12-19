import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createAdmins } from '../src/core/admins.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import status from '../src/commands/status.js';

test('status: counts what Jarvis holds, the same from every chat', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry([status]), { owner: 'boss', store });
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  store.kb.batch({ by: 'boss', chatId: 'boss', source: '' }, (tx) => {
    tx.ensureNode({ key: 'atlas', kind: 'subject', label: 'Atlas' });
    tx.add('atlas', { text: 'x' });
  });
  const ask = async (sender, over) => toPlain(await handle({ text: 'jarvis status', sender, ...over }));
  const expected = /^Status\n- Entries: 1\n- Admins, besides the owner: 1\n- Plain words after save: off\n- Numbered weeks: none\n- Version: \d+\.\d+\.\d+$/;
  assert.match(await ask('boss', { chatId: 'g@g.us', level: 'group' }), expected);
  assert.match(await ask('ana', { chatId: 'ana', level: 'private' }), expected);
  assert.match(await ask('member', { chatId: 'g@g.us', level: 'group' }), /Not allowed: admins only/);
  store.close();
});

test('status: shows plain words, the numbered weeks and the commit of the image', async (t) => {
  process.env.JARVIS_COMMIT = '0123456789abcdef';
  t.after(() => delete process.env.JARVIS_COMMIT);
  const store = createStore();
  store.kb.batch({ by: 'boss', chatId: 'boss', source: '' }, (tx) => tx.setCalendar({ weeks: [{ n: 1, monday: '2026-10-05' }, { n: 2, monday: '2026-10-12' }], breaks: [] }));
  const handle = createDispatcher(createRegistry([status]), { owner: 'boss', store, ask: async () => undefined });
  assert.match(toPlain(await handle({ text: 'jarvis status', sender: 'boss' })), /Plain words after save: on\n- Numbered weeks: 1-2\n- Version: .+ \(0123456\)$/);
  store.close();
});
