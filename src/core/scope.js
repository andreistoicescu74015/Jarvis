/**
 * Declarative permission requirements a command can opt into. The owner is always an admin too.
 *
 * @typedef {Object} Scope
 * @property {boolean} [admin]  Require a Jarvis admin, in every chat (private chats included).
 * @property {boolean} [owner]  Require the owner: for what stops the bot, unlinks it or deletes its data.
 *
 * @typedef {Object} ScopeResult
 * @property {boolean} ok
 * @property {string} [reason]
 */

/**
 * Compare two ids as the same user. Drops a `:device` suffix (`user:3@domain` ->
 * `user@domain`) but keeps the domain, so different id spaces never collide
 * (`x@lid` is NOT `x@s.whatsapp.net`). Bridging those two spaces for one person is
 * the identity store's job (it maps LID <-> phone), not this comparison.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function sameUser(a, b) {
  if (!a || !b) return false;
  const bare = (s) => String(s).trim().toLowerCase().replace(/:\d+(?=@|$)/, '');
  return bare(a) === bare(b);
}

/**
 * Check whether an invocation satisfies a command's scope.
 *
 * @param {Scope} [scope]
 * @param {{ isAdmin: boolean, isOwner: boolean }} ctx
 * @returns {ScopeResult}
 */
export function checkScope(scope, ctx) {
  if (!scope) return { ok: true };
  if (scope.owner && !ctx.isOwner) return { ok: false, reason: 'only the owner can do that' };
  if (scope.admin && !ctx.isAdmin) return { ok: false, reason: 'admins only' };
  return { ok: true };
}
