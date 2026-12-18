import { jidNormalizedUser, isJidGroup, isLidUser, isPnUser } from 'baileys';

/**
 * Identity / JID helpers for the WhatsApp adapter. WhatsApp v7 is LID-primary, so
 * we normalize defensively. Pure functions - no socket, unit-testable with fixtures.
 */

/**
 * Normalize a JID to its bare user form (drops device/agent suffix), tolerating null.
 *
 * @param {string | null | undefined} jid
 * @returns {string} the normalized jid, or '' if absent/invalid.
 */
export function normalizeUser(jid) {
  if (!jid) return '';
  try {
    return jidNormalizedUser(jid) || '';
  } catch {
    return '';
  }
}

/**
 * Turn a typed person into a user JID: an id (from an @mention, or pasted) passes through, and a phone
 * number in international form (`+40 712 345 678`, `0040712345678`) becomes a phone JID. Anything that
 * cannot be one person - a name, a number without its country code, a piece of a number - yields ''.
 *
 * @param {unknown} token
 * @returns {string}
 */
export function toUserJid(token) {
  const t = String(token ?? '').trim();
  if (isLidUser(t) || isPnUser(t)) return t;
  if (t.includes('@')) return '';
  const digits = t.replace(/[^0-9]/g, '').replace(/^00/, '');
  return /^[1-9][0-9]{7,14}$/.test(digits) ? `${digits}@s.whatsapp.net` : '';
}

/**
 * The conversation level of a chat. Group vs private comes from the JID; a group
 * counts as a *community* only when its metadata says so. We read the truthy flags
 * Baileys already surfaces (`isCommunity` / `linkedParent`) rather than calling the
 * community API (which v7 does expose) - classifying runs per message, and the flags
 * are enough to tell a community apart. Without metadata a group stays 'group'.
 *
 * @param {string} remoteJid
 * @param {{ isCommunity?: boolean, linkedParent?: unknown } | undefined} [groupMetadata]
 * @returns {'private'|'group'|'community'}
 */
export function levelOf(remoteJid, groupMetadata) {
  if (!isJidGroup(remoteJid)) return 'private';
  if (groupMetadata && (groupMetadata.isCommunity || groupMetadata.linkedParent)) {
    return 'community';
  }
  return 'group';
}
