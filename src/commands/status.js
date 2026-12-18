import { b, bullet } from '../core/format.js';

/**
 * One answer to "what does Jarvis hold": the announcements and the admins.
 * Read-only, and each line is skipped when the capability behind it is not wired.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'status',
  summary: 'Admin: show what Jarvis holds.',
  usage: 'jarvis status',
  man: 'Counts the announcements and the admins. It only reads; nothing changes.',
  scope: { admin: true },
  run: (ctx) => {
    const lines = [];
    if (ctx.kb) lines.push(`Announcements: ${b(String(ctx.kb.kb.heads().length))}`);
    lines.push(`Admins: ${b(String(ctx.admins.list().length))}`);
    return [b('Status'), bullet(lines)].join('\n');
  },
};
