import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copilotFromEnv, createCopilot } from '../src/ai/copilot.js';

/**
 * The SDK, as far as it is used; `answer` is what the model says and `quota` what GitHub counts, or an error to throw.
 * `start` stands for the start of the engine.
 */
function fakeSdk(answer, quota, start = async () => {}) {
  const seen = { stopped: 0 };
  class CopilotClient {
    constructor(options) {
      seen.client = options;
      seen.folderWasThere = existsSync(options.runtime.baseDirectory);
    }
    async start() {
      seen.started = true;
      return start();
    }
    rpc = {
      account: {
        getQuota: async (asked) => {
          seen.quota = asked;
          if (quota instanceof Error) throw quota;
          return { quotaSnapshots: { premium_interactions: await quota } };
        },
      },
    };
    async createSession(options) {
      seen.session = options;
      return {
        sendAndWait: async (message, timeout) => {
          Object.assign(seen, { message, timeout });
          if (answer instanceof Error) throw answer;
          return { data: { content: answer, model: 'some-model' } };
        },
      };
    }
    async stop() {
      seen.stopped += 1;
    }
  }
  return { seen, load: async () => ({ CopilotClient, RuntimeConnection: { forSpawnedStdio: (o) => o } }) };
}

const question = { system: 'rules', prompt: 'the meeting moves', schema: { type: 'object' } };

test('copilot: asks with no tools, no telemetry and none of the settings of the bot', async () => {
  process.env.JARVIS_TEST_SETTING = 'x';
  const { seen, load } = fakeSdk('{"changes":[]}');
  assert.deepEqual(await createCopilot({ token: 't', load }).ask(question), { changes: [] });
  delete process.env.JARVIS_TEST_SETTING;
  assert.equal(seen.client.mode, 'empty');
  assert.deepEqual(seen.client.github, { token: 't' });
  assert.deepEqual(Object.keys(seen.client.runtime.env).sort(), ['COPILOT_TELEMETRY_DISABLED', 'PATH', 'SystemRoot', 'TEMP', 'TMPDIR', 'TZ']);
  assert.equal(seen.client.runtime.env.TMPDIR, seen.client.runtime.baseDirectory); // what it leaves behind goes with the folder
  assert.equal(seen.session.model, 'auto');
  assert.deepEqual(seen.session.tools, { availableTools: [] });
  assert.deepEqual(seen.session.systemMessage, { mode: 'replace', content: 'rules' });
  assert.deepEqual(seen.message, { prompt: 'the meeting moves', responseSchema: { type: 'object' } });
});

test('copilot: stops the engine and deletes its folder, with an answer and without one', async () => {
  for (const answer of ['{}', 'not json', new Error('the quota is used up')]) {
    const { seen, load } = fakeSdk(answer);
    const warnings = [];
    const log = { debug() {}, info() {}, warn: (m, f) => warnings.push(`${m}: ${f.error}`), error() {} };
    const out = await createCopilot({ token: 't', load, log }).ask(question);
    assert.deepEqual(out, answer === '{}' ? {} : undefined);
    assert.equal(warnings.length, answer === '{}' ? 0 : 1);
    assert.equal(seen.stopped, 1);
    assert.equal(seen.folderWasThere, true);
    assert.equal(existsSync(seen.client.runtime.baseDirectory), false);
    assert.ok(!process.getActiveResourcesInfo().includes('Timeout')); // one that is left would keep the process open
  }
});

test('copilot: auto asks for a capable model, and a fixed one is asked for by its name', async () => {
  const { seen, load } = fakeSdk('{}');
  await createCopilot({ token: 't', load }).ask(question);
  assert.deepEqual([seen.session.model, seen.session.autoTier], ['auto', 'intelligence']);
  await createCopilot({ token: 't', model: 'some-model', load }).ask(question);
  assert.equal(seen.session.model, 'some-model');
  assert.equal('autoTier' in seen.session, false);
});

test('copilot: is there only with a token', () => {
  for (const env of [{}, { COPILOT_GITHUB_TOKEN: '' }]) assert.equal(copilotFromEnv(env), undefined);
  assert.equal(typeof copilotFromEnv({ COPILOT_GITHUB_TOKEN: 't' }).ask, 'function');
});

test('copilot: an SDK that cannot be loaded is no answer', async () => {
  const load = async () => { throw new Error('no engine for this platform'); };
  assert.equal(await createCopilot({ token: 't', load }).ask(question), undefined);
  assert.deepEqual(await createCopilot({ token: 't', load }).credits(), { problem: 'unreachable' });
});

test('copilot: tells how much is left of the month, or why there would be no answer, without asking a model', async () => {
  const month = (left, more) => ({ isUnlimitedEntitlement: false, usageAllowedWithExhaustedQuota: false, remainingPercentage: left, ...more });
  for (const [quota, expected] of [
    [month(83.6), { left: 84 }],
    [month(0), { problem: 'used up' }],
    [month(0, { usageAllowedWithExhaustedQuota: true }), { left: 0 }],
    [month(0, { isUnlimitedEntitlement: true }), {}],
    [undefined, {}],
    [new Error('Failed to fetch Copilot user info: 401 Unauthorized: {"message":"Bad credentials"}'), { problem: 'refused' }],
    [new Error('fetch failed'), { problem: 'unreachable' }],
  ]) {
    const { seen, load } = fakeSdk('{}', quota);
    assert.deepEqual(await createCopilot({ token: 't', load }).credits(), expected);
    assert.deepEqual([seen.quota, seen.session, seen.stopped], [{ gitHubToken: 't' }, undefined, 1]);
    assert.equal(existsSync(seen.client.runtime.baseDirectory), false);
  }
});

test('copilot: neither GitHub nor an engine that does not start keeps anybody waiting', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const never = new Promise(() => {});
  const until = async (isTrue) => { while (!isTrue()) await new Promise((r) => setImmediate(r)); };
  for (const [quota, start] of [[never], [undefined, () => never]]) {
    const { seen, load } = fakeSdk('{}', quota, start);
    const answer = createCopilot({ token: 't', load }).credits();
    await until(() => (start ? seen.started : seen.quota));
    t.mock.timers.tick(10_000);
    assert.deepEqual(await answer, { problem: 'unreachable' });
    assert.equal(seen.stopped, 1);
  }
  const { seen, load } = fakeSdk('{}', undefined, () => never);
  const answer = createCopilot({ token: 't', load }).ask(question);
  await until(() => seen.started);
  t.mock.timers.tick(60_000);
  assert.equal(await answer, undefined);
  assert.equal(seen.stopped, 1);
});

test('copilot: an engine that failed leaves no timer that would end the bot later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const unhandled = t.mock.fn();
  process.on('unhandledRejection', unhandled);
  t.after(() => process.off('unhandledRejection', unhandled));
  const failed = async () => { throw new Error('spawn failed'); };
  for (const load of [failed, fakeSdk('{}', undefined, failed).load, fakeSdk('{}').load]) {
    const client = createCopilot({ token: 't', load });
    await client.credits();
    await client.ask(question);
    t.mock.timers.tick(60_000);
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(unhandled.mock.callCount(), 0);
});
