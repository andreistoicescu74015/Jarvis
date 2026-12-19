import { b, code } from '../core/format.js';

/**
 * Owner: wipe everything Jarvis stores and restart clean. The WhatsApp login and the admins are kept, so
 * it is NOT a logout. Irreversible, so `reset` alone only says what `reset all` does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'reset',
  summary: 'Wipe everything Jarvis stores.',
  usage: 'jarvis reset all',
  details:
    `${code('jarvis reset all')} deletes all the information, then restarts. It cannot be undone.\n` +
    'The WhatsApp login, the owner and the admins survive it: this is not a logout.',
  scope: { owner: true },
  requires: ['lifecycle.wipe'],
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'all'),
  run: (ctx) => {
    if ((ctx.args[0] ?? '').toLowerCase() !== 'all') {
      return `This deletes everything that is saved, for good. Type ${code('jarvis reset all')} if you mean it.`;
    }
    ctx.lifecycle.wipe();
    return `${b('Wiping all data and restarting.')} The WhatsApp login, the owner and the admins are kept.`;
  },
};
