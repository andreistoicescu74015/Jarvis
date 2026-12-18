import { isJidGroup } from 'baileys';
import { nullLogger } from '../core/log.js';

/**
 * Proactive delivery: the ONE path every unattended send (a scheduled message) takes. It enforces
 * the same activation gate as inbound commands: never post into a group an admin has not
 * authorized. Extracted from the composition root so this glue is unit-testable; everything it
 * touches is injected.
 *
 * The return value follows the scheduler's delivery protocol: `false` DECLINES (the destination is
 * currently ineligible - the job stays pending, never counted fired); any other value means the job
 * fired.
 *
 * @param {{
 *   send: (chatId: string, message: string) => unknown,
 *   isActive: (chatId: string) => boolean,
 *   requireActivation?: boolean,
 *   log?: import('../core/log.js').Logger,
 * }} deps
 * @returns {(chatId: string, text: string) => Promise<unknown>}
 */
export function createDeliver({ send, isActive, requireActivation = true, log = nullLogger }) {
  return async function deliver(chatId, text) {
    // Never post into a group that is not activated (or was deactivated, or the bot was removed
    // from). Private chats have no activation entry and are never gated. Off when activation is not
    // required.
    if (requireActivation && isJidGroup(chatId) && !isActive(chatId)) {
      log.info('skip scheduled send to an inactive group', { chatId });
      return false; // DECLINE: signal the scheduler this was not delivered, so it leaves the job pending
    }
    return send(chatId, text);
  };
}
