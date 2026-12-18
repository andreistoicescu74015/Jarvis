import { b, code } from '../core/format.js';

const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** A usage summary for an admin: cumulative token totals once the AI has been used, today's spend vs
 * the daily cap (when configured), the provider's DOCUMENTED ceilings (static, tier+plan from env),
 * and the last provider throttle seen - budget and platform limits visible from one place. */
function usageLine(ctx) {
  if (!ctx.aiUsage) return '';
  const { here, global } = ctx.aiUsage.summary();
  const calls = (n) => `${group(n)} call${n === 1 ? '' : 's'}`;
  let out = '';
  if (global.total) {
    out += `\nTokens used - here: ${group(here.total)} (${calls(here.calls)}); all chats: ${group(global.total)} (${calls(global.calls)}).`;
  }
  const cap = ctx.aiUsage.cap ?? 0;
  if (cap > 0) {
    const today = ctx.aiUsage.today();
    out += `\nToday: ${group(today)} / ${group(cap)} daily cap${today >= cap ? ' (reached - AI paused until tomorrow)' : ''}.`;
  }
  // The provider's own documented ceilings, with today's request count against the requests/day one -
  // the limit a chatty day actually hits first on GitHub Models.
  const p = ctx.aiUsage.provider;
  if (p) {
    out +=
      `\nProvider (GitHub Models, ${p.tier}-tier model, Copilot ${p.plan}): today ${group(ctx.aiUsage.todayCalls())} / ${group(p.rpd)} requests; ` +
      `${group(p.rpm)}/min; ${group(p.tokensIn)} in / ${group(p.tokensOut)} out tokens per request ${b(`(documented ${p.docDate})`)}.`;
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
 * the daily cap, the provider's documented rate limits, and the last provider throttle.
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
    `${code('jarvis ai')} shows whether a provider is configured, what has been spent, the provider's own limits, and the last time it throttled us.\n` +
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
