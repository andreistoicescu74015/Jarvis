import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nullLogger } from '../core/log.js';

/** The client the settings describe, or undefined without a token. */
export function copilotFromEnv(env, log) {
  const token = env.COPILOT_GITHUB_TOKEN;
  return token ? createCopilot({ token, model: env.JARVIS_COPILOT_MODEL || undefined, log }) : undefined;
}

/**
 * One question to GitHub Copilot, answered with JSON of a given shape. The SDK is made for coding agents, so
 * everything an agent could do is switched off: it has no tools, no memory and no instructions of its own.
 *
 * The engine runs as a separate process and only while a question is open: it starts in a fraction of a
 * second, gives its memory back, and cannot take the bot down with it. What it writes goes to a temporary
 * folder that is deleted afterwards.
 *
 * @param {{ token: string, model?: string, timeoutMs?: number, log?: import('../core/log.js').Logger, load?: () => Promise<object> }} opts
 *   `load` gives the SDK; tests give their own.
 * @returns {(question: { system: string, prompt: string, schema: object }) => Promise<object | undefined>}
 *   undefined when there is no answer; the reason goes to the log.
 */
export function createCopilot({ token, model = 'auto', timeoutMs = 60_000, log = nullLogger, load = () => import('@microsoft/copilot-sdk') }) {
  return async function ask({ system, prompt, schema }) {
    const started = Date.now();
    let home;
    let client;
    try {
      home = await mkdtemp(join(tmpdir(), 'jarvis-copilot-'));
      // Loaded here, because it is large and most runs of the bot never need it.
      const { CopilotClient, RuntimeConnection } = await load();
      const { PATH, SystemRoot, TZ } = process.env;
      client = new CopilotClient({
        mode: 'empty',
        github: { token },
        observability: { logLevel: 'error' },
        runtime: RuntimeConnection.forSpawnedStdio({
          baseDirectory: home,
          workingDirectory: home,
          // Only what a process needs, so that the settings of the bot stay here. TZ is one of them: the
          // engine puts the current date and time in front of every question.
          env: { PATH, SystemRoot, TZ, TEMP: home, TMPDIR: home, COPILOT_TELEMETRY_DISABLED: 'true' },
        }),
      });
      await client.start();
      const session = await client.createSession({
        model,
        // The credits of a month are many more than admins need. Copilot Free and Student refuse a fixed model.
        ...(model === 'auto' && { autoTier: 'intelligence' }),
        systemMessage: { mode: 'replace', content: system },
        tools: { availableTools: [] },
        github: { telemetryEnabled: false },
        state: { infiniteSessions: { enabled: false } },
        workingDirectory: home,
      });
      const answer = await session.sendAndWait({ prompt, responseSchema: schema }, timeoutMs);
      const json = JSON.parse(answer.data.content);
      log.info('copilot: answered', { model: answer.data.model, ms: Date.now() - started });
      return json;
    } catch (err) {
      log.warn('copilot: no answer', { error: err?.message ?? String(err), ms: Date.now() - started });
      return undefined;
    } finally {
      await client?.stop().catch(() => client.forceStop());
      if (home) await rm(home, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    }
  };
}
