import { code } from '../core/format.js';

/**
 * Stop the bot. Only somebody at the server can start it again, so `shutdown` alone only says what it does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'shutdown',
  summary: ['Stop me.', 'Oprește-mă.'],
  details: [
    `${code('jarvis shutdown now')} stops me until somebody starts me again. On a server set up by the installer that is ${code('npm run server start')} from the computer it was installed from, or a restart of the server. Anywhere else it is ${code('docker compose up -d')}.\n${code('jarvis restart')} stops me and starts me again.`,
    `${code('jarvis shutdown now')} mă oprește până mă pornește cineva la loc. Pe un server pregătit de instalator, asta înseamnă ${code('npm run server start')} de pe calculatorul de pe care s-a făcut instalarea, sau o repornire a serverului. În rest, ${code('docker compose up -d')}.\n${code('jarvis restart')} mă oprește și mă pornește la loc.`,
  ],
  scope: { owner: true },
  requires: ['lifecycle.shutdown'],
  meant: /^(?:stop|quit|exit|(?:opreste|inchide)(?:-?te| botul)?|(?:turn|switch|shut)(?: yourself| it)? (?:off|down)|power off|cum te opresc|how (?:do|can) i (?:stop|turn off|shut down) (?:you|the bot|jarvis))$/,
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'now'),
  run: ({ args, lifecycle, say }) => {
    if (!args.length) {
      return say(
        `This stops me, and I answer nobody until somebody starts me again on the server. Send ${code('jarvis shutdown now')} if you mean it. ${code('jarvis restart')} only restarts me.`,
        `Asta mă oprește și nu mai răspund nimănui până nu mă pornește cineva pe server. Trimite ${code('jarvis shutdown now')} dacă asta vrei. ${code('jarvis restart')} doar mă repornește.`,
      );
    }
    lifecycle.shutdown();
    return say('Stopping. I stay off until somebody starts me on the server.', 'Mă opresc. Rămân oprit până mă pornește cineva pe server.');
  },
};
