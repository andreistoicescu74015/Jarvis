/**
 * Declarative permission requirements a command can opt into. The owner is always an admin too.
 *
 * @typedef {Object} Scope
 * @property {boolean} [admin]  Require a Jarvis admin, in every chat (private chats included).
 * @property {boolean} [owner]  Require the owner: for what stops the bot, unlinks it or deletes its data.
 *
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
 * Whether somebody may run a command with this scope.
 *
 * @param {Scope} [scope]
 * @param {{ isAdmin: boolean, isOwner: boolean }} ctx
 */
export const isInScope = (scope, ctx) => !scope || ((!scope.owner || ctx.isOwner) && (!scope.admin || ctx.isAdmin));
