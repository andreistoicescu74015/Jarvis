import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { createScheduler } from '../src/core/scheduler.js';
import { toPlain } from '../src/core/format.js';
import groups from '../src/commands/groups.js';
import schedule from '../src/commands/schedule.js';
import reset from '../src/commands/reset.js';
import adminCommand from '../src/commands/admin.js';

const ping = { name: 'ping', summary: 'p', run: () => 'pong' };

/**
 * A fake AI client returning a canned chain (or a function of the input). Records every call, so tests
 * can assert what was requested.
 */
function fakeAi(proposal, usage = null) {
  const calls = [];
  return {
    calls,
    translate: async ({ text, tools }) => {
      calls.push({ text, tools });
      const p = typeof proposal === 'function' ? proposal(text, tools) : proposal;
      const commands = p == null ? [] : Array.isArray(p) ? p : [p];
      const out = { commands };
      if (usage) out.usage = usage;
      return out;
    },
  };
}

test('ai dispatch: a natural-language request is translated, run, and echoed as the command', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'schedule', args: { action: 'in', rest: '2h pauza' } });
  const handle = createDispatcher(createRegistry([ping, schedule]), { admins: ['boss'], store, ai, scheduler: createScheduler(store) });
  const out = toPlain(await handle({ text: 'jarvis anunta pauza peste doua ore', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Understood: jarvis schedule in 2h pauza/); // echoes the canonical command
  assert.match(out, /Scheduled s1/); // and the command actually ran
  assert.equal(ai.calls[0].text, 'anunta pauza peste doua ore'); // the model saw the full request (prefix stripped)
  store.close();
});

test('ai dispatch: a valid command never consults the AI (deterministic-first)', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'groups', args: {} });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis ping', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.equal(out, 'pong'); // ran deterministically
  assert.equal(ai.calls.length, 0); // AI was never called for a known command
  store.close();
});

test('ai dispatch: translation is for everyone, not only admins', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis salut bot', sender: 'u', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Understood: jarvis ping/);
  assert.match(out, /pong/);
  assert.equal(ai.calls.length, 1); // a non-admin consults the model too
  store.close();
});

test('ai dispatch: when nothing maps, a friendly nudge (not a blunt error)', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi(null); // no command matched
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis qwerty zxcv', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /didn't catch a command/i);
  assert.equal(ai.calls.length, 1);
  store.close();
});

test('ai dispatch: an incomplete translation (missing a required arg) falls back, never half-runs', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'schedule', args: {} }); // schedule.action is required
  const handle = createDispatcher(createRegistry([ping, schedule]), { admins: ['boss'], store, scheduler: { list: () => [], add: () => ({}), cancel: () => ({}) }, ai });
  const out = toPlain(await handle({ text: 'jarvis programeaza ceva', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /didn't catch a command/i); // the incomplete tool call is dropped
  store.close();
});

test('ai dispatch: an admin can drive an admin-only command in natural language', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'groups', args: { action: 'activate' } });
  const handle = createDispatcher(createRegistry([ping, groups]), {
    admins: ['boss'], store, ai, listGroups: async () => [{ id: 'g@g.us', name: 'G' }],
  });
  const out = toPlain(await handle({ text: 'jarvis porneste-te aici', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Understood: jarvis groups activate/);
  assert.match(out, /Activated Jarvis in/);
  store.close();
});

test('ai dispatch: the tool catalog is scope-filtered (only an admin is offered admin tools)', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} });
  const handle = createDispatcher(createRegistry([ping, groups]), { admins: ['boss'], store, ai });
  await handle({ text: 'jarvis ceva', sender: 'boss', level: 'private', chatId: 'dm' });
  await handle({ text: 'jarvis ceva', sender: 'u', level: 'private', chatId: 'dm2' });
  const offered = ai.calls.map((c) => c.tools.map((t) => t.function.name));
  assert.deepEqual(offered, [['ping', 'groups'], ['ping']]);
  store.close();
});

test('ai dispatch: with no AI client wired, an unknown command is just unknown', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store }); // no ai
  const out = toPlain(await handle({ text: 'jarvis salut', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Unknown command/);
  store.close();
});

test('ai dispatch: AI cannot escalate - an admin-only command proposed for a non-admin is still refused', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'groups', args: { action: 'deactivate' } }); // admin-only command
  const handle = createDispatcher(createRegistry([ping, groups]), { admins: ['boss'], store, ai, listGroups: async () => [] });
  const out = toPlain(await handle({ text: 'jarvis opreste grupul', sender: 'u', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Not allowed/i); // the scope guard refuses it even though AI proposed it
  store.close();
});

test('ai dispatch: a multi-step request runs as a chain, echoing every command in order', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi([
    { command: 'groups', args: { action: 'activate' } },
    { command: 'schedule', args: { action: 'in', rest: '2h pauza' } },
  ]);
  const handle = createDispatcher(createRegistry([ping, groups, schedule]), { admins: ['boss'], store, ai, scheduler: createScheduler(store) });
  const out = toPlain(await handle({ text: 'jarvis porneste-te aici si anunta pauza peste doua ore', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Understood: jarvis groups activate ; jarvis schedule in 2h pauza/); // both echoed, in order
  assert.match(out, /Activated Jarvis in .*\n.*Scheduled s1/); // and both ran, in order
  store.close();
});

test('ai dispatch: an unusable step in a chain is skipped; the valid steps still run', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi([
    { command: 'schedule', args: {} }, // missing the required action -> dropped during resolution
    { command: 'ping', args: {} }, // valid -> runs
  ]);
  const handle = createDispatcher(createRegistry([ping, schedule]), {
    admins: ['boss'], store, ai, scheduler: { list: () => [], add: () => ({}), cancel: () => ({}) },
  });
  const out = toPlain(await handle({ text: 'jarvis fa ceva imposibil si apoi ping', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Understood: jarvis ping/); // only the resolvable step is echoed and run
  assert.match(out, /pong/);
  store.close();
});

test('ai dispatch: a sensitive command (reset) is not auto-run from a translation - the user must type it', async () => {
  const store = createStore({ path: ':memory:' });
  let wiped = 0;
  const ai = fakeAi({ command: 'reset', args: { scope: 'all' } });
  const handle = createDispatcher(createRegistry([ping, reset]), { admins: ['boss'], store, ai, lifecycle: { wipe: () => { wiped += 1; } } });
  const out = toPlain(await handle({ text: 'jarvis sterge absolut tot', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Understood: jarvis reset all/); // it shows what it understood
  assert.match(out, /type .*jarvis reset all.* yourself to confirm/i); // but asks the admin to type it
  assert.equal(wiped, 0); // and does NOT execute it from a guess
  store.close();
});

test('ai dispatch: typing a sensitive command directly runs it (typing is the confirmation)', async () => {
  const store = createStore({ path: ':memory:' });
  let wiped = 0;
  const handle = createDispatcher(createRegistry([ping, reset]), { admins: ['boss'], store, lifecycle: { wipe: () => { wiped += 1; } } });
  const out = toPlain(await handle({ text: 'jarvis reset all', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Wiping all data/i);
  assert.equal(wiped, 1);
  store.close();
});

test('ai dispatch: a destructive SUBCOMMAND (schedule clear) is not auto-run from a translation', async () => {
  const store = createStore({ path: ':memory:' });
  const scheduler = createScheduler(store);
  scheduler.add({ chatId: 'dm', createdBy: 'boss', when: 'in 1h', text: 'keep me' });
  const ai = fakeAi({ command: 'schedule', args: { action: 'clear' } });
  const handle = createDispatcher(createRegistry([ping, schedule]), { admins: ['boss'], store, ai, scheduler });
  const out = toPlain(await handle({ text: 'jarvis sterge toate mesajele programate', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Understood: jarvis schedule clear/);
  assert.match(out, /type .*jarvis schedule clear.* yourself to confirm/i);
  assert.equal(scheduler.list('dm').length, 1); // NOT cleared
  store.close();
});

test('ai dispatch: groups deactivate is not auto-run from a translation even for an admin', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'groups', args: { action: 'deactivate' } });
  const handle = createDispatcher(createRegistry([ping, groups]), {
    admins: ['boss'], store, ai, listGroups: async () => [{ id: 'g@g.us', name: 'G' }],
  });
  const out = toPlain(await handle({ text: 'jarvis opreste grupul asta', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Understood: jarvis groups deactivate/);
  assert.match(out, /type .*jarvis groups deactivate.* yourself to confirm/i); // the full group reset must be typed
  store.close();
});

test('ai dispatch: changing the admin list is suggested, never auto-run', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'admin', args: { action: 'add', person: '40712345678' } });
  const handle = createDispatcher(createRegistry([ping, adminCommand]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis fa-l admin pe 40712345678', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Understood: jarvis admin add 40712345678/);
  assert.match(out, /type .*jarvis admin add 40712345678.* yourself to confirm/i);
  assert.deepEqual(store.scoped('admins').list(), []);
  store.close();
});

test('ai dispatch: an over-long command chain is capped', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi(Array.from({ length: 12 }, () => ({ command: 'ping', args: {} })));
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis fa ping de multe ori', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.equal((out.match(/pong/g) || []).length, 8); // only AI_MAX_CHAIN (8) steps execute, not all 12
  store.close();
});

test('ai dispatch: a translator that throws falls back to a friendly reply (never crashes)', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = { translate: async () => { throw new Error('boom'); } };
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis ceva ce arunca', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /didn't catch a command/i);
  store.close();
});

test('ai dispatch: a mis-used known command gets an AI suggestion of what was meant (not auto-run)', async () => {
  const store = createStore({ path: ':memory:' });
  // A known command typed with natural-language args it cannot parse - a "misuse". The dispatcher asks
  // the AI what was likely meant and appends it as a suggestion; it does NOT run it.
  const ai = fakeAi({ command: 'admin', args: { action: 'list' } });
  const handle = createDispatcher(createRegistry([ping, adminCommand]), { admins: ['boss'], store, ai });
  const out = toPlain(await handle({ text: 'jarvis admin cine sunt', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Usage: jarvis admin/); // the original error is still shown
  assert.match(out, /Did you mean: .*jarvis admin list.*Type it to run/i); // plus a suggestion
  assert.doesNotMatch(out, /Admins \(/); // which did not run
  store.close();
});

test('ai dispatch: a mis-used command with no AI wired just shows the usage (no suggestion)', async () => {
  const store = createStore({ path: ':memory:' });
  const handle = createDispatcher(createRegistry([ping, adminCommand]), { admins: ['boss'], store }); // no ai
  const out = toPlain(await handle({ text: 'jarvis admin cine sunt', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /Usage: jarvis admin/);
  assert.doesNotMatch(out, /Did you mean/i);
  store.close();
});

test('ai dispatch: token usage reported by the model is recorded per-context and globally', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} }, { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  await handle({ text: 'jarvis fa un ping', sender: 'u', level: 'group', chatId: 'g@g.us' });
  assert.equal(store.scoped('ai-usage').get('g@g.us').total, 30); // per-context (the chat id)
  assert.equal(store.scoped('ai-usage').get('g@g.us').calls, 1);
  assert.equal(store.scoped('ai-usage').get('*').total, 30); // and the running global total
  store.close();
});

test('ai dispatch: a deterministic command records no AI usage (the model is never called)', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} }, { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  await handle({ text: 'jarvis ping', sender: 'boss', level: 'private', chatId: 'dm' });
  assert.equal(store.scoped('ai-usage').get('*'), undefined); // a known command short-circuits before any AI call
  store.close();
});

test('ai dispatch: once the daily token cap is reached, the model is not called again', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} }, { prompt_tokens: 60, completion_tokens: 0, total_tokens: 60 });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai, aiDailyCap: 50 });
  // First NL request: under the cap -> translated, run, records 60 tokens (crossing the 50 cap).
  assert.match(toPlain(await handle({ text: 'jarvis fa un ping', sender: 'boss', level: 'private', chatId: 'dm' })), /pong/);
  assert.equal(ai.calls.length, 1);
  // Second NL request: today's spend (60) is over the cap -> the model is skipped, deterministic nudge.
  const second = toPlain(await handle({ text: 'jarvis alt ceva acum', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(second, /didn't catch a command/i);
  assert.equal(ai.calls.length, 1); // NOT called again - the budget held
  store.close();
});

test('ai dispatch: a deterministic command still works after the AI cap is hit', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} }, { prompt_tokens: 100, completion_tokens: 0, total_tokens: 100 });
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai, aiDailyCap: 10 });
  await handle({ text: 'jarvis fa un ping', sender: 'boss', level: 'private', chatId: 'dm' }); // spends 100, over the 10 cap
  const out = toPlain(await handle({ text: 'jarvis ping', sender: 'boss', level: 'private', chatId: 'dm' })); // a typed command
  assert.equal(out, 'pong'); // deterministic commands are unaffected by the AI budget
  assert.equal(ai.calls.length, 1); // the typed command ran without touching the model
  store.close();
});

test('ai dispatch: a provider 429 during translation is remembered for an admin to see', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = { calls: [], translate: async () => ({ commands: [], limit: { type: 'UserByModelByDay', retryAfterSec: 60 } }) };
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  await handle({ text: 'jarvis do something', sender: 'boss', level: 'group', chatId: 'g@g.us' });
  const noted = store.scoped('ai-usage').get('#limit');
  assert.equal(noted.type, 'UserByModelByDay');
  assert.equal(noted.retryAfterSec, 60);
  store.close();
});

test('ai dispatch: throttled calls still count toward the daily request view', async () => {
  // Regression: the requests/day line froze exactly while the provider 429ed, because only
  // usage-carrying responses were counted. Attempts are counted before the call now.
  const store = createStore({ path: ':memory:' });
  const ai = { translate: async () => ({ commands: [], limit: { type: 'UserByModelByDay', retryAfterSec: 60 }, failed: true }) };
  const handle = createDispatcher(createRegistry([ping]), { admins: ['boss'], store, ai });
  await handle({ text: 'jarvis do something', sender: 'boss', level: 'group', chatId: 'g@g.us' });
  await handle({ text: 'jarvis do something else', sender: 'boss', level: 'group', chatId: 'g@g.us' });
  assert.equal(store.scoped('ai-usage').get('#today').calls, 2); // both throttled attempts counted
  store.close();
});

test('ai dispatch: a schedule line with no readable time gets a suggestion, never an auto-run', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'schedule', args: { action: 'in', rest: '2h suna la dentist' } });
  const handle = createDispatcher(createRegistry([schedule]), {
    admins: ['boss'], store, ai, scheduler: createScheduler(store),
  });
  const out = toPlain(await handle({ text: 'jarvis schedule suna la dentist', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /couldn't find a date or time/i);
  assert.match(out, /Did you mean: .*jarvis schedule in 2h suna la dentist.*Type it to run/i);
  assert.equal(createScheduler(store).listAll().length, 0); // suggested only - nothing was scheduled
  store.close();
});

test('ai dispatch: a rejection with a clear cause stays a plain answer and costs no model call', async () => {
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'ping', args: {} });
  const handle = createDispatcher(createRegistry([schedule]), {
    admins: ['boss'], store, ai, scheduler: createScheduler(store),
  });
  const out = toPlain(await handle({ text: 'jarvis schedule at 2020-01-01 09:00 old', sender: 'boss', level: 'group', chatId: 'g@g.us' }));
  assert.match(out, /already past/);
  assert.doesNotMatch(out, /Did you mean/i); // the caller knows exactly what to change
  assert.equal(ai.calls.length, 0); // so the model is never consulted for it
  store.close();
});

test('ai dispatch: the model can activate a group whose name has spaces', async () => {
  // The tool bridge refuses a non-variadic argument containing a space, so before this the model
  // could only ever name single-word groups while typing the same thing worked.
  const store = createStore({ path: ':memory:' });
  const ai = fakeAi({ command: 'groups', args: { action: 'activate', id: 'Anul 3 Info' } });
  const handle = createDispatcher(createRegistry([groups]), {
    admins: ['boss'], store, ai,
    listGroups: async () => [{ id: 'g@g.us', name: 'Anul 3 Info' }, { id: 'h@g.us', name: 'Licenta' }],
  });
  const out = toPlain(await handle({ text: 'jarvis porneste-te in grupul Anul 3 Info', sender: 'boss', level: 'private', chatId: 'dm' }));
  assert.match(out, /Understood: jarvis groups activate Anul 3 Info/);
  assert.match(out, /Activated Jarvis in Anul 3 Info/);
  assert.equal(store.scoped('activation').has('g@g.us'), true);
  store.close();
});
