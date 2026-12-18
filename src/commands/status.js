import { b, i, bullet } from '../core/format.js';

/**
 * One answer to "how is Jarvis set up here": whether it is switched on in this group, how many
 * admins it has, and what it is going to post here. Read-only, and each line is skipped when the
 * capability behind it is not wired, so it degrades instead of lying.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'status',
  summary: 'Admin: show how Jarvis is set up in this chat.',
  usage: 'jarvis status',
  man:
    'Sums up this chat in one answer: whether Jarvis is switched on here, how many admins it has, ' +
    'and how many messages it is scheduled to post here.\n' +
    'It only reads; nothing changes.',
  scope: { admin: true },
  run: (ctx) => {
    const lines = [];

    // Switched on here? Private chats are never gated, so the question does not apply there.
    if (ctx.activation && ctx.level !== 'private') {
      lines.push(`Jarvis is ${b(ctx.activation.isActive(ctx.chatId) ? 'on here' : 'off here')}`);
    }

    const admins = ctx.admins.list().length;
    lines.push(`Admins: ${b(String(admins))}`);

    if (ctx.scheduler) {
      const jobs = ctx.scheduler.list();
      const paused = jobs.filter((j) => j.disabled).length;
      lines.push(`Scheduled here: ${b(String(jobs.length))}${paused ? ` ${i(`(${paused} paused)`)}` : ''}`);
    }

    return [b('Status'), bullet(lines)].join('\n');
  },
};
