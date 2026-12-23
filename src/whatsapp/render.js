import { toWhatsApp } from '../core/format.js';

/**
 * Render the core's OutboundMessage into a Baileys send-content object. Safe
 * surface only: text. Buttons / lists / templates /
 * interactive are deliberately not produced (deprecated; ban risk for non-business
 * accounts). The reply's neutral markup is rendered to WhatsApp formatting here, at
 * the platform boundary. Pure - no socket.
 *
 * @param {string | { text: string }} out
 * @returns {{ text: string, linkPreview: null }}
 */
export function toContent(out) {
  const text = toWhatsApp(typeof out?.text === 'string' ? out.text : String(out ?? ''));
  return { text, linkPreview: null }; // or Baileys looks for a preview of every link, and warns that it cannot make one
}
