import { code } from '../core/format.js';

/**
 * Unlink the bot from WhatsApp. Nobody gets an answer until somebody at the server scans a new QR code, so `logout`
 * alone only says what it does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'logout',
  summary: ['Unlink me from WhatsApp.', 'Deconectează-mă de la WhatsApp.'],
  details: [
    `${code('jarvis logout now')} unlinks me from my WhatsApp account, then restarts me. I answer nobody until somebody scans the new QR code in the log on the server, as the first time. What is saved, the owner and the admins stay.\n${code('jarvis reset all')} does the opposite: it deletes what is saved and keeps the link.`,
    `${code('jarvis logout now')} mă deconectează de la contul meu de WhatsApp, apoi mă repornește. Nu mai răspund nimănui până nu scanează cineva noul cod QR din jurnalul de pe server, ca prima dată. Tot ce e salvat, proprietarul și adminii rămân.\n${code('jarvis reset all')} face invers: șterge ce e salvat și păstrează conectarea.`,
  ],
  scope: { owner: true },
  requires: ['lifecycle.logout'],
  meant: /^(?:log ?out|log off|sign out|disconnect|deconecteaza(?:-?te)?|unlink)$/,
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'now'),
  run: ({ args, lifecycle, say }) => {
    if (!args.length) {
      return say(
        `This unlinks me from WhatsApp, not you. I then answer nobody until somebody scans a new QR code in the log on the server. Send ${code('jarvis logout now')} if you mean it.`,
        `Asta mă deconectează de la WhatsApp pe mine, nu pe tine. Apoi nu mai răspund nimănui până nu scanează cineva un cod QR nou din jurnalul de pe server. Trimite ${code('jarvis logout now')} dacă asta vrei.`,
      );
    }
    lifecycle.logout();
    return say('Logging out. To link me again, scan the new QR code in the log on the server.', 'Mă deconectez. Ca să mă conectezi din nou, scanează noul cod QR din jurnalul de pe server.');
  },
};
