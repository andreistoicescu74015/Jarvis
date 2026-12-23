import { code } from '../core/format.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'shutdown',
  summary: 'Stop Jarvis.',
  usage: 'jarvis shutdown',
  details:
    `Stops Jarvis until somebody starts it: on a server set up by the installer with ${code('npm run server start')} from the computer it was installed from, or by restarting the server; anywhere else with ${code('docker compose up -d')}.\n` +
    `${code('jarvis restart')} stops it and starts it again.`,
  scope: { owner: true },
  requires: ['lifecycle.shutdown'],
  takes: (args) => !args.length,
  run: (ctx) => {
    ctx.lifecycle.shutdown();
    return 'Stopping. I stay off until somebody starts me on the server.';
  },
};
