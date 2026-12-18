import { nullLogger } from './log.js';

/**
 * GitHub Models (OpenAI-compatible) client. `translate` maps a natural-language request onto the
 * available command tools (a chain of one or more, in order). It is the ONLY non-deterministic part
 * of the system and is deliberately thin and best-effort: any failure - no token, network error,
 * timeout, an unexpected shape - resolves to no commands, so the deterministic bot is
 * never blocked by the AI (ADR-0003). The model only PROPOSES commands; the dispatcher still
 * authorizes and runs each one. `fetchImpl` is injectable so tests stay offline.
 *
 * The provider is a config triple (baseUrl / token / model): GitHub Models today, swappable
 * to any OpenAI-compatible endpoint (Azure AI Foundry, OpenAI, ...) with no code change.
 */

// Translation-only: map to tools, or call no tool when nothing fits (no free-text answer).
const SYSTEM_PROMPT = [
  'You are the command interpreter for a WhatsApp assistant named Jarvis.',
  'A user has addressed Jarvis in natural language (any language, including Romanian).',
  'Translate their request into one or more of the available command tools, called with the right arguments.',
  'Rules:',
  '- Map the request to tool calls. A multi-step request ("post this in two hours, then show the status") becomes several tool calls, in the order they should run. If nothing fits, call no tool.',
  '- Use ONLY the tools offered - they are exactly what is possible in this chat. Do not invent commands, or arguments the user did not imply.',
  '- Keep names, phone numbers, mentions and ids verbatim.',
].join('\n');

/** Attach the provider's token usage to a translate result when the response reports it. */
const withUsage = (out, usage) => (usage ? { ...out, usage } : out);

/**
 * @param {{
 *   token?: string,
 *   baseUrl?: string,
 *   model?: string,
 *   fetchImpl?: typeof fetch,
 *   log?: import('./log.js').Logger,
 *   timeoutMs?: number,
 *   maxTokens?: number,
 *   system?: string,
 * }} [opts]
 * @returns {{ translate: (input: { text: string, tools: object[] }) => Promise<{ commands: Array<{ command: string, args: object }>, usage?: object, limit?: { type: string, retryAfterSec: number }, failed?: boolean }> } | null}
 *   The client is null when no token is configured - AI is simply off and the caller stays
 *   deterministic-only. `translate` resolves to the model's tool calls (`commands`, a chain in order),
 *   empty on any failure. A 429 additionally carries `limit` (the provider throttle the response
 *   reported), for visibility. `failed` marks every response where the model was never really
 *   consulted (a non-ok status, a network error, a timeout), as opposed to a successful call that
 *   simply mapped nothing.
 */
export function createAiClient({
  token = '',
  baseUrl = 'https://models.github.ai/inference',
  model = 'openai/gpt-4o-mini',
  fetchImpl = fetch,
  log = nullLogger,
  timeoutMs = 8000,
  maxTokens = 800,
  system = SYSTEM_PROMPT,
} = {}) {
  if (!token) return null;
  const EMPTY = { commands: [] };

  /**
   * One provider call: the timeout, 429 capture and error isolation. Resolves `{ ok: true, data }`, or `{ ok: false }` with an
   * optional `limit` - it never throws.
   */
  async function post(body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          model,
          temperature: 0,
          // Bound one completion (cost discipline): tool calls are tiny, and without this a runaway
          // completion's size is unbounded.
          max_tokens: maxTokens,
          ...body,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        // A 429 is the provider's rate limiter: capture what its headers say (the quota that tripped,
        // e.g. `UserByModelByDay`, and the advised wait) so an admin can SEE the throttle from
        // `jarvis ai` instead of guessing why the AI went quiet. Other failures stay a plain warn.
        // Every non-ok response is a failure, so callers can tell "the model was never really
        // consulted" apart from "it ran and mapped nothing".
        if (res.status === 429) {
          const limit = {
            type: res.headers?.get?.('x-ratelimit-type') || '',
            retryAfterSec: Number(res.headers?.get?.('retry-after')) || 0,
          };
          log.warn('ai: provider rate limit hit', { status: 429, ...limit });
          return { ok: false, limit };
        }
        log.warn('ai: request failed', { status: res.status });
        return { ok: false };
      }
      return { ok: true, data: await res.json() };
    } catch (err) {
      log.warn('ai: request error', { error: err?.message ?? String(err) });
      return { ok: false }; // network error / timeout - the model was never consulted
    } finally {
      clearTimeout(timer);
    }
  }

  async function translate({ text, tools } = {}) {
    if (!text || !Array.isArray(tools) || !tools.length) return EMPTY;
    const r = await post({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: text },
      ],
      tools,
      tool_choice: 'auto', // map to a tool, or decline
    });
    if (!r.ok) return { ...EMPTY, ...(r.limit ? { limit: r.limit } : {}), failed: true };
    const data = r.data;
    const message = data?.choices?.[0]?.message;
    const calls = message?.tool_calls;
    if (Array.isArray(calls) && calls.length) {
      const commands = [];
      for (const call of calls) {
        const name = call?.function?.name;
        if (!name) continue;
        let args = {};
        try {
          const parsed = call.function.arguments ? JSON.parse(call.function.arguments) : {};
          if (parsed && typeof parsed === 'object') args = parsed;
        } catch {
          args = {}; // a malformed argument blob still yields a valid (argument-less) proposal
        }
        commands.push({ command: name, args });
      }
      return withUsage({ commands }, data?.usage);
    }
    return withUsage({ commands: [] }, data?.usage); // no tool call: nothing mapped
  }

  return { translate };
}
