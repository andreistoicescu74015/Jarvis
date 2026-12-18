import { b, code } from '../core/format.js';

/**
 * Admin: wipe everything Jarvis stores and restart clean. The WhatsApp login and the admins are kept, so
 * it is NOT a logout. Irreversible, so `reset` alone only says what `reset all` does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'reset',
  summary: 'Admin: wipe everything Jarvis stores.',
  usage: 'jarvis reset all',
  man:
    `${code('jarvis reset all')} deletes the announcements and the scheduled messages, then restarts. It cannot be undone.\n` +
    'The WhatsApp login, the owner and the admins survive it: this is not a logout.',
  scope: { admin: true },
  confirm: true, // destructive - never auto-run from an AI translation; the user must type it
  params: [{ name: 'scope', enum: ['all'], required: true, desc: 'always "all": it wipes everything' }],
  run: (ctx) => {
    if ((ctx.args[0] ?? '').toLowerCase() !== 'all') {
      return `This deletes every announcement and scheduled message, for good. Type ${code('jarvis reset all')} if you mean it.`;
    }
    if (typeof ctx.lifecycle?.wipe !== 'function') return 'Not available here.';
    ctx.lifecycle.wipe();
    return `${b('Wiping all data and restarting.')} The WhatsApp login, the owner and the admins are kept.`;
  },
};
