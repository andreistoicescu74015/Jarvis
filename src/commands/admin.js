import { b, i, code, bullet, esc } from '../core/format.js';
import { misuse } from '../core/reply.js';

const USAGE = 'jarvis admin | admin add <@user|number> | admin remove <@user|number> | admin claim';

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
  const lines = all.map((a) => `${b(friendlyId(a.id))} ${code(esc(a.id))}${a.owner ? ` ${i('(owner)')}` : ''}`);
  return [`${b('Admins')} ${i(`(${all.length})`)}`, bullet(lines)].join('\n');
}

/**
 * Show the admins, and let the owner change who they are. `claim` is the bootstrap: while Jarvis has no
 * owner, the dispatcher lets anyone run it, and it works only from a private chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'admin',
  summary: 'Admin: list the admins; the owner adds and removes them.',
  usage: USAGE,
  man:
    'An admin records and changes the information, in every chat. The owner can too, and is the only one who can add or remove admins, ' +
    'delete all the data, or stop, restart and log out Jarvis. ' +
    'Everyone else can ask about the announcements and use help, man, ping and whoami.\n' +
    `${code('jarvis admin')} shows the owner and the admins.\n` +
    `${code('jarvis admin add @user')} makes someone an admin; a phone number with its country code works too.\n` +
    `${code('jarvis admin remove @user')} takes it away.\n` +
    `The owner is the ${code('JARVIS_OWNER')} setting. Without it, the first person to send ${code('jarvis admin claim')} in a private chat becomes the owner.`,
  scope: { admin: true },
  // Adding, removing or claiming changes who controls the bot: the AI translator never auto-runs it.
  confirm: (args) => ['add', 'remove', 'claim'].includes((args[0] ?? '').toLowerCase()),
  params: [
    { name: 'action', enum: ['list', 'add', 'remove', 'claim'], desc: 'list the admins, add or remove one (owner only), or claim the owner role' },
    { name: 'person', desc: '@mention or phone number with its country code (for add/remove)' },
  ],
  run: (ctx) => {
    const sub = (ctx.args[0] ?? '').toLowerCase();

    if (sub === 'claim') {
      if (ctx.isOwner) return 'You are already the owner.';
      if (ctx.admins.hasOwner()) return 'Jarvis already has an owner.';
      if (ctx.level !== 'private') return 'To claim, message me in a private chat (not from a group).';
      return ctx.admins.claim() ? 'You are now the owner.' : 'Jarvis already has an owner.';
    }

    if (!sub || sub === 'list') return list(ctx);

    if (sub === 'add' || sub === 'remove') {
      if (!ctx.isOwner) return 'Not allowed: only the owner can add or remove admins.';
      const person = named(ctx);
      if (!person) return misuse(`Usage: ${code(`jarvis admin ${sub} <@user|number>`)}`);
      const who = b(friendlyId(person));
      if (ctx.admins.isOwner(person)) return `${who} is the owner, and has every right an admin has.`;
      if (sub === 'add') {
        if (ctx.isSelf(person)) return 'Jarvis cannot be its own admin.';
        return ctx.admins.add(person) ? `${who} is now an admin.` : `${who} is already an admin.`;
      }
      return ctx.admins.remove(person) ? `${who} is no longer an admin.` : `${who} is not an admin.`;
    }

    return misuse(`Usage: ${code(USAGE)}`);
  },
};
