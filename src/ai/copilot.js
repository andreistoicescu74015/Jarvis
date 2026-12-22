import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nullLogger } from '../core/log.js';

const CREDITS_MS = 10_000;

/** The client the settings describe, or undefined without a token. */
export function copilotFromEnv(env, log) {
  const token = env.COPILOT_GITHUB_TOKEN;
  return token ? createCopilot({ token, model: env.JARVIS_COPILOT_MODEL || undefined, log }) : undefined;
}

/**
 * GitHub Copilot, for one question at a time, answered with JSON of a given shape. The SDK is made for coding
 * agents, so everything an agent could do is switched off: it has no tools, no memory and no instructions of its own.
 *
 * The engine runs as a separate process and only while a question is open: it starts in a fraction of a
 * second, gives its memory back, and cannot take the bot down with it. What it writes goes to a temporary
 * folder that is deleted afterwards.
 *
 * @param {{ token: string, model?: string, timeoutMs?: number, log?: import('../core/log.js').Logger, load?: () => Promise<object> }} opts
 *   `load` gives the SDK; tests give their own.
 * @returns {{
 *   ask: (question: { system: string, prompt: string, schema: object }) => Promise<object | undefined>,
 *   credits: () => Promise<{ left?: number, problem?: 'refused' | 'used up' | 'unreachable' }>,
 * }}  `ask` gives undefined when there is no answer; the reason goes to the log. `credits` tells whether there would
 *   be one now, and what percentage of the credits of the month is left when they are counted. It asks no model and costs nothing.
 */
export function createCopilot({ token, model = 'auto', timeoutMs = 60_000, log = nullLogger, load = () => import('@microsoft/copilot-sdk') }) {
  /** Start the engine, let `use` work with it, and leave nothing behind. The start and the work may take `ms` together. */
  async function withEngine(ms, use) {
    let home;
    let client;
    let timer;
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
      const late = new Promise((_, reject) => (timer = setTimeout(reject, ms, new Error('no answer in time'))));
      return await Promise.race([client.start().then(() => use(client, home)), late]);
    } finally {
      clearTimeout(timer);
      await client?.stop().catch(() => client.forceStop());
      if (home) await rm(home, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    }
  }

  async function ask({ system, prompt, schema }) {
    const started = Date.now();
    try {
      const { content, model: used } = await withEngine(timeoutMs, async (client, home) => {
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
        return (await session.sendAndWait({ prompt, responseSchema: schema }, timeoutMs)).data;
      });
      const json = JSON.parse(content);
      log.info('copilot: answered', { model: used, ms: Date.now() - started });
      return json;
    } catch (err) {
      log.warn('copilot: no answer', { error: err?.message ?? String(err), ms: Date.now() - started });
      return undefined;
    }
  }

  async function credits() {
    try {
      const { quotaSnapshots } = await withEngine(CREDITS_MS, (client) => client.rpc.account.getQuota({ gitHubToken: token }));
      const month = quotaSnapshots.premium_interactions;
      if (!month || month.isUnlimitedEntitlement) return {};
      if (month.remainingPercentage <= 0 && !month.usageAllowedWithExhaustedQuota) return { problem: 'used up' };
      return { left: Math.round(month.remainingPercentage) };
    } catch (err) {
      log.warn('copilot: the credits are not known', { error: err?.message ?? String(err) });
      return { problem: /\b40[13]\b/.test(err?.message) ? 'refused' : 'unreachable' };
    }
  }

  return { ask, credits };
}
