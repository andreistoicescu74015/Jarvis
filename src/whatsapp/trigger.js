import { areJidsSameUser } from 'baileys';

/**
 * The addressing rule for WhatsApp. In a group a message is for the bot iff its text starts with the
 * prefix or the bot is @mentioned; the rest of the conversation is not read. A private chat is a
 * conversation with the bot, so every message in it is. Pure, fixture-testable.
 */

/**
 * True if the bot is among the mentioned JIDs (LID-aware match). The bot is
 * addressable by more than one id - its phone-number JID and its LID - and in v7
 * groups a mention usually arrives as the LID, so `selfId` may be either form (or
 * an array of forms) and a match against any one counts.
 *
 * @param {string[] | undefined} mentionedJid
 * @param {string | string[]} selfId  The bot's own JID(s) - phone-number and/or LID.
 * @returns {boolean}
 */
export function mentionsBot(mentionedJid, selfId) {
  const selves = (Array.isArray(selfId) ? selfId : [selfId]).filter(Boolean);
  if (!selves.length || !Array.isArray(mentionedJid)) return false;
  return mentionedJid.some((jid) => selves.some((self) => areJidsSameUser(jid, self)));
}

/**
 * Whether text begins with the addressing prefix (case-insensitive): exactly the
 * prefix, or the prefix followed by a space.
 *
 * @param {string} text
 * @param {string} prefix
 * @returns {boolean}
 */
export function startsWithPrefix(text, prefix) {
  const t = (text ?? '').trim().toLowerCase();
  const p = prefix.toLowerCase();
  return t === p || (t.startsWith(p) && /\s/.test(t.charAt(p.length)));
}

/**
 * Remove the bot's `@mention` token(s) from text so the command parses cleanly.
 * WhatsApp renders a mention as `@<user>`, where `<user>` is the JID's user part.
 * The mention may use either of the bot's id forms (phone-number or LID), so we
 * strip the user part of each `selfId`.
 *
 * @param {string} text
 * @param {string | string[]} selfId  The bot's own JID(s) (e.g. `1234@s.whatsapp.net`, `5678@lid`).
 * @returns {string} text with the bot mention removed and the spaces around it collapsed. Line breaks and
 *   the indentation after them stay, because a command may be written on several lines.
 */
export function stripBotMention(text, selfId) {
  const selves = (Array.isArray(selfId) ? selfId : [selfId]).filter(Boolean);
  let out = String(text ?? '');
  for (const self of selves) {
    const user = String(self).split('@')[0].split(':')[0];
    if (user) out = out.replace(new RegExp(`@${user}\\b`, 'g'), '');
  }
  return out.replace(/[^\S\r\n]+/g, ' ').trim();
}

/**
 * Resolve addressing for an inbound message. `handle` says whether the adapter should process it at all;
 * `named`, whether the message calls the bot by its prefix or a mention; `bare` marks text without the
 * prefix, which the core must parse as a bare command; `text` is what the core should parse (the mention
 * stripped when `bare`).
 *
 * @param {{ text: string, level: 'private'|'group', mentionedJid?: string[] }} msg
 * @param {{ selfId: string | string[], prefix: string }} opts
 * @returns {{ handle: boolean, named: boolean, bare: boolean, text: string }}
 */
export function resolveAddressing(msg, { selfId, prefix }) {
  const hasPrefix = startsWithPrefix(msg.text, prefix);
  const named = hasPrefix || mentionsBot(msg.mentionedJid, selfId);
  return {
    handle: named || (msg.level === 'private' && !!msg.text.trim()),
    named,
    bare: !hasPrefix,
    text: hasPrefix ? msg.text : stripBotMention(msg.text, selfId),
  };
}
