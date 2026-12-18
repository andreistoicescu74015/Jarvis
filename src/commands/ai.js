import { b, code } from '../core/format.js';

const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** A usage summary for an admin: cumulative token totals once the AI has been used, today's spend vs
 * the daily cap (when configured), and the last provider throttle seen. */
function usageLine(ctx) {
  if (!ctx.aiUsage) return '';
  const used = ctx.aiUsage.summary();
  let out = '';
  if (used.total) out += `\nTokens used: ${group(used.total)} (${group(used.calls)} call${used.calls === 1 ? '' : 's'}).`;
  const cap = ctx.aiUsage.cap ?? 0;
  if (cap > 0) {
    const today = ctx.aiUsage.today();
    out += `\nToday: ${group(today)} / ${group(cap)} daily cap${today >= cap ? ' (reached - AI paused until tomorrow)' : ''}.`;
  }
  const hit = ctx.aiUsage.lastLimit ? ctx.aiUsage.lastLimit() : undefined;
  if (hit) {
    const d = new Date(hit.at);
    const pad = (n) => String(n).padStart(2, '0');
    const at = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    out += `\nLast provider throttle: ${hit.type || '429'} at ${at}${hit.retryAfterSec ? ` (retry after ${group(hit.retryAfterSec)}s)` : ''}.`;
  }
  return out;
}

/**
 * Admin-only: what the AI layer costs and whether it is on. Natural-language command translation is
 * on whenever an AI provider is configured; this shows that, the token usage, today's spend against
 * the daily cap, and the last provider throttle.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'ai',
  summary: 'Admin: show the AI usage and limits.',
  usage: 'jarvis ai',
  man:
    'With an AI provider configured, a command written in plain words is translated to the real one, for anyone. ' +
    'A command that changes things is only ever suggested, never run from a guess.\n' +
    `${code('jarvis ai')} shows whether a provider is configured, what has been spent, and the last time the provider throttled us.\n` +
    `The provider is set with the ${code('GITHUB_MODELS_TOKEN')} setting; without it only exact commands work.`,
  scope: { admin: true },
  requires: ['aiUsage'],
  run: (ctx) => {
    const state = ctx.aiUsage.available
      ? `Natural-language commands are ${b('on')}.`
      : `${b('No AI provider is configured')}, so only exact commands work.`;
    return `${state}${usageLine(ctx)}`;
  },
};
