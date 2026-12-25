import { isJidGroup, isLidUser, isPnUser, normalizeMessageContent, PSA_WID } from 'baileys';
import { normalizeUser } from './identity.js';

/**
 * Turn a raw Baileys message into the core's inbound shape (plus `mentionedJid`,
 * which the trigger needs). Pure - no socket. `normalizeMessageContent` unwraps
 * ephemeral / viewOnce / edited wrappers first. Returns null when there is no usable text (media
 * without a caption, reactions, etc.), and for what no person can be answered in: status updates,
 * broadcasts, channels and WhatsApp's own service messages.
 *
 * @param {{ key?: object, message?: object }} wa  A WAMessage (proto.IWebMessageInfo).
 * @returns {(import('../core/app.js').InboundMessage & { mentionedJid: string[] }) | null}
 */
export function toInbound(wa) {
  const key = wa?.key ?? {};
  const remoteJid = key.remoteJid ?? '';
  const isGroup = isJidGroup(remoteJid);
  const isPerson = (isPnUser(remoteJid) || isLidUser(remoteJid)) && normalizeUser(remoteJid) !== normalizeUser(PSA_WID);
  if (!isGroup && !isPerson) return null;

  const content = normalizeMessageContent(wa?.message);
  if (!content) return null;

  const text = extractText(content);
  if (text == null) return null; // nothing addressable (no text / caption)

  const sender = normalizeUser(key.participant || remoteJid);
  const ctxInfo = contextInfoOf(content);

  return {
    kind: 'message',
    text,
    chatId: remoteJid,
    sender,
    level: isGroup ? 'group' : 'private',
    fromMe: !!key.fromMe,
    mentionedJid: ctxInfo?.mentionedJid ?? [],
    raw: wa,
  };
}

/** Text from a normalized content node: plain conversation, extended text, or a media caption. */
function extractText(content) {
  if (typeof content.conversation === 'string') return content.conversation;
  if (content.extendedTextMessage?.text != null) return content.extendedTextMessage.text;
  const caption =
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption;
  return caption != null ? caption : null;
}

/** The contextInfo carried by whichever content node has it (extended text or media). */
export function contextInfoOf(content) {
  return (
    content.extendedTextMessage?.contextInfo ??
    content.imageMessage?.contextInfo ??
    content.videoMessage?.contextInfo ??
    content.documentMessage?.contextInfo ?? // mirror extractText, which also reads a document's caption
    null
  );
}
