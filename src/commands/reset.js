import { b, code } from '../core/format.js';

/**
 * Owner: delete all the information and restart clean. The WhatsApp login and the admins are kept, so
 * it is NOT a logout. `undo` cannot take it back, so `reset` alone only says what `reset all` does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'reset',
  summary: 'Delete all the information.',
  usage: 'jarvis reset all',
  details:
    `${code('jarvis reset all')} deletes all the information, then restarts. ${code('jarvis undo')} cannot take it back.\n` +
    'What was saved before the last daily copy stays on the server for 14 days, and longer in its backups. The wiki says how to bring it back.\n' +
    'The WhatsApp login, the owner, the admins, and the ids and phone numbers of the people who wrote to Jarvis survive it: this is not a logout.',
  scope: { owner: true },
  requires: ['lifecycle.wipe'],
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'all'),
  run: (ctx) => {
    if ((ctx.args[0] ?? '').toLowerCase() !== 'all') {
      return `This deletes everything that is saved. What was saved before the last daily copy stays on the server for 14 days, and longer in its backups. Type ${code('jarvis reset all')} if you mean it.`;
    }
    ctx.lifecycle.wipe();
    return `${b('Wiping all data and restarting.')} The WhatsApp login, the owner, the admins, the ids and phone numbers of people, and the daily copies of the last 14 days are kept.`;
  },
};
