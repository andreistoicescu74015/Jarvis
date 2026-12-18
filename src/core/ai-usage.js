/**
 * AI token accounting: record the token usage the model API reports for each `translate` call -
 * so an admin can SEE what the AI layer costs. Storage-only and best-effort: a missing or token-less usage payload records nothing and
 * never throws. Lives behind the KV store like the scheduler.
 *
 * The running total is `{ calls, prompt, completion, total, since }`, stored under `*` in the
 * `ai-usage` namespace. A separate self-resetting `#today` bucket holds the current local day's total,
 * which `allows(cap)` gates for the daily budget.
 *
 * @param {import('../store/index.js').Store} store
 * @param {{ now?: () => number }} [opts]  Injected epoch-ms clock for the `since` stamp (tests pass a fixed one).
 */
export function createAiUsage(store, { now = () => Date.now() } = {}) {
  const usage = store.scoped('ai-usage');
  const TOTAL = '*';
  const TODAY = '#today'; // a single self-resetting bucket: { date, total, calls } for the current local day
  const LIMIT = '#limit'; // the last provider throttle seen (a 429): { at, type, retryAfterSec }
  const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

  // Server-local calendar day as YYYY-MM-DD - the daily-budget window (matches the TZ used for schedules).
  const dayStr = (ms) => {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  // Today's bucket; a stale one (its date is not today) reads as empty - the day rolled over.
  const todayTotal = () => {
    const cur = usage.get(TODAY);
    return cur?.date === dayStr(now()) ? num(cur.total) : 0;
  };

  function read() {
    const v = usage.get(TOTAL);
    return {
      calls: num(v?.calls),
      prompt: num(v?.prompt),
      completion: num(v?.completion),
      total: num(v?.total),
      since: num(v?.since) || now(),
    };
  }

  function add(u) {
    const cur = read();
    usage.set(TOTAL, {
      calls: cur.calls + 1,
      prompt: cur.prompt + u.prompt,
      completion: cur.completion + u.completion,
      total: cur.total + u.total,
      since: cur.since,
    });
  }

  return {
    /**
     * Record one model call's usage. `raw` is the provider's usage object (OpenAI-compatible:
     * `prompt_tokens` / `completion_tokens` / `total_tokens`). A nullish or token-less payload is
     * ignored. The total and today's bucket move together (atomic).
     */
    record(raw) {
      const prompt = num(raw?.prompt_tokens);
      const completion = num(raw?.completion_tokens);
      const total = num(raw?.total_tokens) || prompt + completion;
      if (total <= 0) return;
      const u = { prompt, completion, total };
      store.transaction(() => {
        add(u);
        usage.set(TODAY, { date: dayStr(now()), total: todayTotal() + total });
      });
    },
    /**
     * Remember a provider throttle (a 429): what tripped (`type`, e.g. `UserByModelByDay`) and the
     * advised wait. One snapshot - the LAST one is what an admin needs to see in `jarvis ai`.
     */
    noteLimit({ type = '', retryAfterSec = 0 } = {}) {
      usage.set(LIMIT, { at: now(), type: String(type), retryAfterSec: num(retryAfterSec) });
    },
    /** The last provider throttle seen, or undefined if none was ever recorded. */
    lastLimit() {
      const v = usage.get(LIMIT);
      return v ? { at: num(v.at), type: String(v.type ?? ''), retryAfterSec: num(v.retryAfterSec) } : undefined;
    },
    /** The running total, for display. */
    summary: read,
    /** Total tokens spent so far in the current server-local day (the daily-budget window). */
    today: todayTotal,
    /** Is another model call within the daily token budget? `cap <= 0` means no cap (always allowed). */
    allows(cap) {
      return !(cap > 0) || todayTotal() < cap;
    },
  };
}
