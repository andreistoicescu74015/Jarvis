import { b, code } from '../core/format.js';

/**
 * Admin: reset Jarvis's memory. "reset" clears THIS chat's data (its scheduled messages) from
 * wherever it is run; "reset all" wipes everything, the announcements too, and restarts with a clean
 * store, keeping the WhatsApp login and the admin list (it is NOT a logout). Irreversible - run it
 * deliberately.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'reset',
  summary: 'Admin: clear this chat, or wipe everything.',
  usage: 'jarvis reset | reset all',
  man:
    'Admins only, and irreversible.\n' +
    `${code('jarvis reset')} clears what THIS chat holds: its scheduled messages.\n` +
    'It leaves whether Jarvis is on here untouched; deactivating then reactivating a group is the full reset.\n' +
    `${code('jarvis reset all')} wipes everything - announcements, schedules, activations - and restarts clean.\n` +
    'Your WhatsApp login and the admin list survive it: this is not a logout.',
  scope: { admin: true },
  confirm: true, // destructive - never auto-run from an AI translation; the user must type it
  params: [{ name: 'scope', enum: ['all'], desc: '"all" wipes everything and restarts clean; omit to reset just this chat' }],
  run: (ctx) => {
    const sub = (ctx.args[0] ?? '').toLowerCase();
    if (sub === 'all') {
      if (typeof ctx.lifecycle?.wipe !== 'function') return 'Not available here.';
      ctx.lifecycle.wipe();
      return `${b('Wiping all data and restarting.')} Your WhatsApp login and the admin list are kept.`;
    }
    if (typeof ctx.resetContext !== 'function') return 'Resetting is unavailable here.';
    ctx.resetContext();
    return "Cleared this chat's scheduled messages.";
  },
};
