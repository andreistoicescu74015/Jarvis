import { GREETING, NAME } from '../core/parse.js';

/**
 * The addressing rule for WhatsApp: a message is for the bot only when it starts with the bot's name, in a
 * private chat as in a group. The core recognizes the name; this covers a mention picked from the list, also after a
 * greeting.
 * WhatsApp writes one as `@<user>`, where `<user>` is the user part of the mentioned id, and the bot has two
 * ids: its phone number and its LID, which is the usual one in groups.
 *
 * @param {string} text
 * @param {string[]} selfIds  The bot's own ids (`1234@s.whatsapp.net`, `5678@lid`).
 * @returns {string} the text with a mention of the bot at its start replaced by its name.
 */
export function mentionToName(text, selfIds) {
  const greeting = GREETING.exec(text.trimStart())?.[0] ?? '';
  const said = text.trimStart().slice(greeting.length);
  const user = selfIds.map((id) => id.split('@')[0]).find((u) => u && said.startsWith(`@${u}`));
  return user ? `${greeting}${NAME}${said.slice(user.length + 1)}` : text;
}
