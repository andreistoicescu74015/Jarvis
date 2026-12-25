import { jidNormalizedUser, isLidUser, isPnUser } from 'baileys';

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
 * cannot be one person - a name, a number without its country code, a piece of a number, a mistyped id - yields ''.
 *
 * @param {unknown} token
 * @returns {string}
 */
export function toUserJid(token) {
  const t = String(token ?? '').trim();
  // A mistyped id in JARVIS_OWNER would name nobody, and the log would not say so.
  if (isLidUser(t) || isPnUser(t)) return /^[1-9]\d*(?::\d+)?@[^@]+$/.test(t) ? t : '';
  if (t.includes('@')) return '';
  const digits = t.replace(/[^0-9]/g, '').replace(/^00/, '');
  return /^[1-9][0-9]{7,14}$/.test(digits) ? `${digits}@s.whatsapp.net` : '';
}
