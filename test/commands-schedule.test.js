import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createScheduler } from '../src/core/scheduler.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import schedule from '../src/commands/schedule.js';
import { toPlain } from '../src/core/format.js';

const setup = (now = 0, opts = {}) => {
  const store = createStore({ path: ':memory:' });
  const scheduler = createScheduler(store, { now: () => now });
  const dispatch = createDispatcher(createRegistry([schedule]), { admins: ['boss'], store, scheduler, ...opts });
  const handle = async (m) => toPlain(await dispatch(m)); // render like an adapter, for assertions
  return { store, scheduler, handle };
};
const msg = (text, over = {}) => ({ text, sender: 'boss', chatId: 'A', level: 'group', ...over });

test('schedule: "in" creates a one-time job and list shows it', async () => {
  const { handle } = setup();
  assert.match(await handle(msg('jarvis schedule in 2h Stand-up')), /Scheduled s1 for /);
  assert.match(await handle(msg('jarvis schedule list')), /s1:.*-> "Stand-up"/);
});

test('schedule: "every" creates a repeating job', async () => {
  const { handle } = setup();
  assert.match(await handle(msg('jarvis schedule every 1d Daily reminder')), /every 1d, first at/);
});

test('schedule: "at" schedules an absolute server-local time', async () => {
  const { handle } = setup(new Date('2026-06-17T08:00').getTime());
  assert.match(await handle(msg('jarvis schedule at 2026-06-18 09:30 Deadline')), /Scheduled s1 for 2026-06-18 09:30/);
});

test('schedule: a past "at" time and a bad spec are refused with a hint', async () => {
  const { handle } = setup(new Date('2030-01-01T00:00').getTime());
  assert.match(await handle(msg('jarvis schedule at 2020-01-01 09:00 old')), /already past/);
  assert.match(await handle(msg('jarvis schedule in 5x nope')), /Bad time/);
});

test('schedule: missing message shows usage', async () => {
  const { handle } = setup();
  assert.match(await handle(msg('jarvis schedule in 2h')), /Usage: jarvis schedule in/);
});

test('schedule: cancel removes the job, from any chat', async () => {
  const { handle } = setup();
  await handle(msg('jarvis schedule in 2h X'));
  assert.match(await handle(msg('jarvis schedule cancel s1', { chatId: 'B' })), /Cancelled s1/);
  assert.match(await handle(msg('jarvis schedule list')), /Nothing scheduled/);
  assert.match(await handle(msg('jarvis schedule cancel s9')), /No scheduled message "s9"/);
});

test('schedule: only an admin can schedule, in a group or in a private chat', async () => {
  const { handle } = setup();
  for (const level of ['group', 'private']) {
    assert.match(await handle(msg('jarvis schedule in 1h x', { level, sender: 'member' })), /Not allowed: admins only/);
    assert.match(await handle(msg('jarvis schedule in 1h x', { level })), /Scheduled s/);
  }
});

test('schedule: unavailable when no scheduler is configured (e.g. without a store)', async () => {
  const handle = createDispatcher(createRegistry([schedule]), { admins: ['boss'], store: createStore({ path: ':memory:' }) });
  assert.match(await handle(msg('jarvis schedule list')), /can't do that here/i);
});

test('schedule: clear (and "cancel all") cancels every scheduled message', async () => {
  const { handle } = setup();
  await handle(msg('jarvis schedule in 1h a'));
  await handle(msg('jarvis schedule in 2h b'));
  assert.match(await handle(msg('jarvis schedule clear')), /Cancelled all 2/i);
  assert.match(await handle(msg('jarvis schedule list')), /Nothing scheduled/i);
  await handle(msg('jarvis schedule in 1h c'));
  assert.match(await handle(msg('jarvis schedule cancel all')), /Cancelled all 1/i); // alias
});

test('schedule: disable pauses without deleting; list tags it; enable resumes', async () => {
  const { handle } = setup();
  await handle(msg('jarvis schedule every 1d standup'));
  assert.match(await handle(msg('jarvis schedule disable s1')), /Paused s1/i);
  assert.match(await handle(msg('jarvis schedule list')), /\(paused\)/i); // kept, tagged
  assert.match(await handle(msg('jarvis schedule enable s1')), /Resumed s1/i);
  assert.match(await handle(msg('jarvis schedule disable all')), /Paused all 1/i);
});

test('schedule: plain language schedules and list shows the extracted message', async () => {
  const { handle } = setup(new Date('2026-06-17T08:00').getTime());
  assert.match(await handle(msg('jarvis schedule call mom tomorrow at 9am')), /Scheduled s1 for 2026-06-18 09:00/);
  assert.match(await handle(msg('jarvis schedule list')), /s1:.*-> "call mom"/);
});

test('schedule: plain language with no time is refused with a hint', async () => {
  const { handle } = setup();
  assert.match(await handle(msg('jarvis schedule buy some milk')), /couldn't find a date or time/i);
});

test('schedule: plain-language recurrence points back to "every"', async () => {
  const { handle } = setup();
  assert.match(await handle(msg('jarvis schedule daily standup')), /every <N>/i);
});

test('schedule: the list is the same from every chat, and says where each message goes', async () => {
  const { scheduler, handle } = setup(0, { listGroups: async () => [{ id: 'A', name: 'Study Group' }] });
  scheduler.add({ chatId: 'A', when: 'in 1h', text: 'stand up' });
  scheduler.add({ chatId: 'B', when: 'in 2h', text: 'other room' });
  const fromB = await handle(msg('jarvis schedule list', { chatId: 'B' }));
  assert.match(fromB, /s1: at .+ in Study Group -> "stand up"/); // named from the platform's group list
  assert.match(fromB, /s2: at \S+ \S+ -> "other room"/); // this chat needs no name
  assert.match(await handle(msg('jarvis schedule list')), /s2: at .+ in B -> "other room"/); // no name known: the id
});

test('schedule: the list survives a platform that cannot name its groups (ids still answer)', async () => {
  const { scheduler, handle } = setup(0, { listGroups: async () => { throw new Error('socket down'); } });
  scheduler.add({ chatId: 'B', when: 'in 1h', text: 'stand up' });
  assert.match(await handle(msg('jarvis schedule list')), /in B -> "stand up"/);
});

test('schedule: a bare "all" is still a natural-language reminder', async () => {
  const { handle } = setup(new Date('2026-06-17T08:00').getTime());
  const out = await handle(msg('jarvis schedule all hands meeting tomorrow at 9am'));
  assert.match(out, /Scheduled s1 for 2026-06-18 09:00/);
});

test('schedule: a long list is capped to the soonest, saying what it left out', async () => {
  const { scheduler, handle } = setup();
  for (let n = 1; n <= 25; n++) scheduler.add({ chatId: 'A', when: `in ${n}h`, text: `job ${n}` });
  const out = await handle(msg('jarvis schedule list'));
  assert.match(out, /Showing the 20 soonest of 25/);
  assert.match(out, /-> "job 1"/); // the soonest is there...
  assert.doesNotMatch(out, /-> "job 25"/); // ...the far end is not
  assert.ok(out.split('\n').length <= 22);
});
