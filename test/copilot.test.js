import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copilotFromEnv, createCopilot } from '../src/ai/copilot.js';

/** The SDK, as far as it is used; `answer` is what the model says, or an error to throw. */
function fakeSdk(answer) {
  const seen = { stopped: 0 };
  class CopilotClient {
    constructor(options) {
      seen.client = options;
      seen.folderWasThere = existsSync(options.runtime.baseDirectory);
    }
    async start() {}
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
  assert.deepEqual(await createCopilot({ token: 't', load })(question), { changes: [] });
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
    const out = await createCopilot({ token: 't', load, log })(question);
    assert.deepEqual(out, answer === '{}' ? {} : undefined);
    assert.equal(warnings.length, answer === '{}' ? 0 : 1);
    assert.equal(seen.stopped, 1);
    assert.equal(seen.folderWasThere, true);
    assert.equal(existsSync(seen.client.runtime.baseDirectory), false);
  }
});

test('copilot: auto asks for a capable model, and a fixed one is asked for by its name', async () => {
  const { seen, load } = fakeSdk('{}');
  await createCopilot({ token: 't', load })(question);
  assert.deepEqual([seen.session.model, seen.session.autoTier], ['auto', 'intelligence']);
  await createCopilot({ token: 't', model: 'some-model', load })(question);
  assert.equal(seen.session.model, 'some-model');
  assert.equal('autoTier' in seen.session, false);
});

test('copilot: is there only with a token', () => {
  for (const env of [{}, { COPILOT_GITHUB_TOKEN: '' }]) assert.equal(copilotFromEnv(env), undefined);
  assert.equal(typeof copilotFromEnv({ COPILOT_GITHUB_TOKEN: 't' }), 'function');
});

test('copilot: an SDK that cannot be loaded is no answer', async () => {
  const load = async () => { throw new Error('no engine for this platform'); };
  assert.equal(await createCopilot({ token: 't', load })(question), undefined);
});
