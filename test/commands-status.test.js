import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store/index.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { commands } from '../src/commands/index.js';
import { toPlain } from '../src/core/format.js';
import { toUserJid } from '../src/whatsapp/identity.js';

/** A bot on 22 December 2026 with an owner, `boss`, and two admins who were added in October and have written. */
async function setup(t, opts = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 9, 5, 9) });
  const store = createStore();
  t.after(() => store.close());
  const day = (d, hour = 9) => t.mock.timers.setTime(new Date(2026, 11, d, hour).getTime());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ...opts });
  const say = async (sender, text, over = {}) => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'private', chatId: sender, ...over }));
  const save = async (sender, text) => {
    await say(sender, `save ${text}`);
    assert.match(await say(sender, 'yes'), /^Saved/);
  };
  for (const id of ['ana', 'dan']) {
    await say('boss', `admin add ${id}`);
    await say(id, 'ping');
  }
  day(22);
  return { store, say, save, day, group: { level: 'group', chatId: 'g@g.us' } };
}

const FACTS = '- Entries: 1\n- Admins, besides the owner: 2\n- Saving in plain words: off\n- Numbered weeks: none\n- Version: ';
const NOBODY = 'Nobody else changed anything in the last 14 days.';

test('status: counts what Jarvis holds, the same for every admin and in a group', async (t) => {
  const { say, save, group } = await setup(t);
  await save('ana', 'add atlas\ntext: x');
  const facts = await say('dan', 'status');
  assert.ok(facts.startsWith(`Status\n${FACTS}`), facts);
  assert.match(facts, /Version: \d+\.\d+\.\d+$/);
  assert.equal(await say('dan', 'status', group), facts);
  assert.equal(await say('boss', 'status', group), `${facts}\nIn a private chat I show you more.`);
  assert.match(await say('guest', 'status', group), /^Only my admins can send that\./m);
});

test('status: shows plain words, the numbered weeks and the commit of the image', async (t) => {
  process.env.JARVIS_COMMIT = '0123456789abcdef';
  t.after(() => delete process.env.JARVIS_COMMIT);
  const { store, say } = await setup(t, { ask: async () => undefined });
  store.kb.batch({ by: 'boss', chatId: 'boss', source: '' }, (tx) => tx.setCalendar({ weeks: [{ n: 1, monday: '2026-10-05' }, { n: 2, monday: '2026-10-12' }], breaks: [] }));
  assert.match(await say('ana', 'status'), /Saving in plain words: on\n- Numbered weeks: 1-2\n- Version: .+ \(0123456\)$/);
});

test('status: tells the owner that all is well, and then says so first', async (t) => {
  const { say, save, day } = await setup(t);
  assert.ok((await say('boss', 'status')).startsWith(`All is well. ${NOBODY}\n\nStatus\n`));
  assert.equal(await say('boss', 'status changes'), NOBODY);
  assert.equal(await say('boss', 'status change'), NOBODY);
  day(1);
  await save('ana', 'add atlas\ntext: x'); // three weeks ago
  day(22);
  await save('boss', 'fix #1\ntext: y'); // the owner knows
  assert.ok((await say('boss', 'status')).startsWith(`All is well. ${NOBODY}\n\nStatus\n${FACTS.replace('off', 'off. How to switch it on: https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis#plain-words-for-admins')}`));
});

test('status: the owner sees in a private chat who saved what, and with one more word the old and the new values', async (t) => {
  const resolveUser = (id) => (id === 'ana' ? '40700000002@s.whatsapp.net' : id);
  const { say, save, group } = await setup(t, { resolveUser, match: (a, b) => resolveUser(a) === resolveUser(b) });
  await save('boss', 'add atlas/meeting\nwhen: 14.01 10:00');
  await save('ana', 'move #1\nwhen: 15.01 11:00');
  assert.ok((await say('boss', 'status')).startsWith([
    'Changed by others, last 14 days',
    '+40700000002, 1 save',
    '- 22 December: #1 Atlas: meeting, moved',
    'jarvis status changes shows the old and the new values.',
    '',
    'Status',
  ].join('\n')));
  assert.equal(await say('boss', 'status changes'), [
    'Changed by others, last 14 days',
    '+40700000002, 22 December, 09:00',
    '- Move: Atlas: meeting (#1)',
    '   When: Friday, 15 January 2027, 11:00 (was: Thursday, 14 January 2027, 10:00)',
  ].join('\n'));
  assert.equal(await say('boss', 'status changes', group), 'I show the changes only in a private chat.');
  assert.equal(await say('dan', 'status changes'), 'Only the owner can see that.');
  assert.match(await say('guest', 'status changes'), /^Only my admins can send that\./m);
  assert.match(await say('boss', 'status of atlas'), /^Atlas: meeting/); // a question
});

test('status: an admin who never wrote is named after two weeks, because the number may be wrong', async (t) => {
  const { say, day } = await setup(t);
  day(8);
  await say('boss', 'admin add eva');
  day(22, 8);
  assert.match(await say('boss', 'status'), /^All is well/);
  day(22, 10);
  const alert = 'Needs your attention\n- eva has been an admin since 8 December and has not written to me since. If the number is wrong: jarvis admin remove eva\n\n';
  assert.ok((await say('boss', 'status')).startsWith(`${alert}${NOBODY}\n\nStatus\n`));
  await say('eva', 'when is the party?');
  assert.match(await say('boss', 'status'), /^All is well/);
});

test('status: the command it suggests removes an admin who was added with a mention', async (t) => {
  const { say, day, group } = await setup(t, { resolveUser: (typed) => toUserJid(typed) || typed });
  day(1);
  await say('boss', 'admin add @200000000000022', { ...group, mentionedJid: ['200000000000022@lid'] });
  day(22);
  const [, command] = /^- 200000000000022 has been an admin since 1 December .*: jarvis (.+)$/m.exec(await say('boss', 'status'));
  assert.match(await say('boss', command), /is no longer an admin/, command);
});

test('status: an admin who saved something is not said to have written nothing', async (t) => {
  const { store, say, save, day } = await setup(t);
  await save('ana', 'add atlas\ntext: x');
  const admins = store.scoped('admins');
  for (const { key, value } of admins.list()) admins.set(key, { ...value, used: undefined }); // it was not recorded until now
  day(23);
  const [alert] = (await say('boss', 'status')).split('\n\n');
  assert.match(alert, /dan has been an admin/);
  assert.doesNotMatch(alert, /ana/);
});

test('status: names what comes in the next three days and is not confirmed, in order', async (t) => {
  const { say, save } = await setup(t);
  const add = (key, when, more = '\ncertainty: tentative') => `add s/${key}\nwhen: ${when}${more}`;
  const alerts = async () => (await say('boss', 'status')).split('\n\n')[0].split('\n');
  await save('boss', [
    add('third', '25.12 10:00'),
    add('fourth', '26.12'),
    add('first', '23.12 09:00\nwhen: 20.01 10:00'),
    add('sure', '24.12', ''),
    add('called-off', '24.12'),
    add('expired', '24.12', '\ncertainty: tentative\nuntil: 21.12'),
  ].join('\n\n'));
  await save('boss', 'cancel #5');
  assert.deepEqual(await alerts(), [
    'Needs your attention',
    '- In the next 3 days, and saved as not confirmed: #3 S: first, Wednesday, 23 December, 09:00; #1 S: third, Friday, 25 December, 10:00. When it is certain: jarvis save update #3 with certainty: confirmed on the next line',
  ]);
  await save('boss', 'update #3\ncertainty: confirmed'); // as it says
  await save('boss', [add('weekly', 'every thu 16:00'), add('today', '22.12 23:00'), add('fifth', '25.12 11:00')].join('\n\n'));
  assert.match((await alerts())[1], /: #8 S: today, Tuesday, 22 December, 23:00; #7 S: weekly, every Thursday, 16:00; #1 S: third, Friday, 25 December, 10:00; and 1 more\. When/);
});

test('status: the owner sees which entries have no date', async (t) => {
  const { say, save } = await setup(t);
  await save('boss', 'add nova/plan\nwhen: tbd');
  assert.match(await say('boss', 'status'), /^All is well[\s\S]+\n- Entries: 1\n- Without a date: #1 Nova: plan\n- Admins/);
  await save('boss', 'add nova/visit\nwhen: tbd\n\nadd nova/old\nwhen: tbd');
  await save('boss', 'cancel #3');
  assert.match(await say('boss', 'status'), /\n- Without a date: #1 Nova: plan, and 1 more\n/);
  assert.doesNotMatch(await say('ana', 'status'), /Without a date/);
});

test('status: a daily copy that was not made is told, and one of yesterday is fine', async (t) => {
  let day;
  const { say } = await setup(t, { server: { lastCopy: () => day } });
  assert.match(await say('boss', 'status'), /^Needs your attention\n- There is no daily copy of the data\. The disk of the server may be full\.\n/);
  day = '2026-12-20';
  assert.match(await say('boss', 'status'), /^Needs your attention\n- The last daily copy of the data is of 20 December\. The disk/);
  day = '2026-12-21';
  assert.match(await say('boss', 'status'), /^All is well/);
});

test('status: the owner is told why plain words do not work, or what is left of the month', async (t) => {
  let credits = { left: 84 };
  let asked = 0;
  const { say, group } = await setup(t, { ask: async () => undefined, server: { lastCopy: () => '2026-12-22', credits: async () => { asked += 1; return credits; } } });
  assert.match(await say('boss', 'status'), /^All is well[\s\S]+\n- Saving in plain words: on, 84% of the credits of this month left\n/);
  credits = {};
  assert.match(await say('boss', 'status'), /\n- Saving in plain words: on\n/);
  const how = ' How to give me a new one: https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis#plain-words-for-admins';
  for (const [problem, why, more = ''] of [['refused', 'GitHub refuses the token, which may have expired', how], ['used up', 'the credits of this month are used up'], ['unreachable', 'GitHub Copilot cannot be reached']]) {
    credits = { problem };
    const out = await say('boss', 'status');
    assert.ok(out.startsWith(`Needs your attention\n- Saving in plain words does not work: ${why}. The fixed form works.${more}\n`), out);
    assert.match(out, /\n- Saving in plain words: not working\n/);
  }
  asked = 0;
  assert.match(await say('ana', 'status'), /\n- Saving in plain words: on\n/);
  await say('boss', 'status', group);
  assert.equal(asked, 0); // GitHub is asked only for the owner
});
