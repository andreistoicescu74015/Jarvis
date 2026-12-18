import { b, i, code, bullet, esc } from '../core/format.js';
import { misuse } from '../core/reply.js';

const USAGE = 'jarvis admin | admin list | admin add <@user|number> | admin remove <@user|number> | admin claim';

/** A readable id: the phone number for a WhatsApp user, else the bare user part. */
function friendlyId(id) {
  const s = String(id || 'unknown');
  if (!s.includes('@')) return s;
  const user = s.split('@')[0].split(':')[0];
  return s.includes('@s.whatsapp.net') ? `+${user}` : user;
}

/** The person a command names: an @mention (preferred), or a typed id or phone number (spaces allowed). */
function named(ctx) {
  const raw = ctx.mentions?.length ? ctx.mentions[0] : ctx.args.slice(1).join(' ');
  return raw ? ctx.resolveUser(raw) : '';
}

function list(ctx) {
  const all = ctx.admins.list();
  if (!all.length) return `No admins yet. Send ${code('jarvis admin claim')} in a private chat to become the first.`;
  const lines = all.map((a) => `${b(friendlyId(a.id))} ${code(esc(a.id))}${a.fixed ? ` ${i('(fixed)')}` : ''}`);
  return [`${b('Admins')} ${i(`(${all.length})`)}`, bullet(lines)].join('\n');
}

/**
 * Manage Jarvis's admins, the only role there is. Admins may use every command, in every chat;
 * everyone else gets the read-only ones. `claim` is the bootstrap: while Jarvis has no admin at all,
 * the dispatcher lets anyone run it, and it works only from a private chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'admin',
  summary: 'Admin: list, add or remove the admins of Jarvis.',
  usage: USAGE,
  man:
    'Admins can use every command, in every chat. Everyone else can only read: help, man, ping and whoami.\n' +
    `${code('jarvis admin list')} (or just ${code('jarvis admin')}) shows the admins.\n` +
    `${code('jarvis admin add @user')} makes someone an admin; a phone number with its country code works too.\n` +
    `${code('jarvis admin remove @user')} takes it away. The last admin cannot be removed.\n` +
    `Admins from the ${code('JARVIS_ADMINS')} setting are marked fixed and cannot be removed from chat.\n` +
    `${code('jarvis admin claim')} makes you the first admin, and only works while Jarvis has none, from a private chat.`,
  scope: { admin: true },
  // Adding, removing or claiming changes who controls the bot: the AI translator never auto-runs it.
  confirm: (args) => ['add', 'remove', 'claim'].includes((args[0] ?? '').toLowerCase()),
  params: [
    { name: 'action', enum: ['list', 'add', 'remove', 'claim'], desc: 'list the admins, add or remove one, or claim the first admin slot' },
    { name: 'person', desc: '@mention or phone number with its country code (for add/remove)' },
  ],
  run: (ctx) => {
    const sub = (ctx.args[0] ?? '').toLowerCase();

    if (sub === 'claim') {
      if (ctx.admins.exists()) return ctx.isAdmin ? 'You are already an admin.' : 'Jarvis already has an admin.';
      if (ctx.level !== 'private') return 'To claim, message me in a private chat (not from a group).';
      return ctx.admins.claim() ? 'You are now an admin.' : 'Jarvis already has an admin.';
    }

    if (!sub || sub === 'list') return list(ctx);

    if (sub === 'add' || sub === 'remove') {
      const person = named(ctx);
      if (!person) return misuse(`Usage: ${code(`jarvis admin ${sub} <@user|number>`)}`);
      const who = b(friendlyId(person));
      if (sub === 'add') {
        if (ctx.isSelf(person)) return 'Jarvis cannot be its own admin.';
        return ctx.admins.add(person) ? `${who} is now an admin.` : `${who} is already an admin.`;
      }
      switch (ctx.admins.remove(person)) {
        case 'removed':
          return `${who} is no longer an admin.`;
        case 'fixed':
          return `${who} is a fixed admin, set outside chat, and cannot be removed here.`;
        case 'last':
          return `${who} is the last admin. Add another one first.`;
        default:
          return `${who} is not an admin.`;
      }
    }

    return misuse(`Usage: ${code(USAGE)}`);
  },
};
