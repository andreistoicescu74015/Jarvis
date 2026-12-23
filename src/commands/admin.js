import { b, i, code, bullet, esc } from '../core/format.js';
import { friendlyId } from '../core/people.js';
import { dayOf } from '../kb/calendar.js';
import { dayText } from '../kb/present.js';

const USAGE = 'jarvis admin | admin add <@user|number> | admin remove <@user|number> | admin claim';

/** The person a command names: an @mention (preferred), or a typed id or phone number (spaces allowed). */
function named(ctx) {
  const [mention, ...others] = ctx.mentions ?? [];
  if (others.length || (mention && ctx.args.some((arg) => /^\+?\d/.test(arg)))) return ''; // or the second one would be left out without a word
  const raw = mention ?? ctx.args.slice(1).join(' ');
  return raw ? ctx.resolveUser(raw) : '';
}

/** Since when somebody is an admin and when they saved last, so that the owner sees a role that nobody uses. */
function useOf({ id, at, used }, { kb, resolveUser }) {
  const day = (ms) => dayText(dayOf(ms), kb.cal());
  const saved = kb.kb.lastSaves().filter((s) => resolveUser(s.by) === resolveUser(id)).map((s) => s.at);
  return `${at ? `, since ${day(at)}` : ''}, ${saved.length ? `last save ${day(Math.max(...saved))}` : used ? 'no save' : 'has not written since'}`;
}

function list(ctx) {
  const all = ctx.admins.list();
  const title = `${b('Admins')} ${i(`(${all.length})`)}`;
  if (ctx.level !== 'private') return `${title}\nI show who they are only in a private chat.`;
  const lines = all.map((a) => `${b(friendlyId(ctx.resolveUser(a.id) || a.id))} ${code(esc(a.id))}${a.owner ? ` ${i('(owner)')}` : ctx.isOwner && ctx.kb ? useOf(a, ctx) : ''}`);
  return [title, bullet(lines)].join('\n');
}

/**
 * Show the admins, and let the owner change who they are. `claim` is the bootstrap: while Jarvis has no
 * owner, the dispatcher lets anyone run it, and it works only from a private chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'admin',
  summary: 'List the admins; the owner adds and removes them.',
  usage: USAGE,
  details:
    'An admin records and changes the information, in every chat. The owner can too, and is the only one who can add or remove admins, ' +
    'delete all the data, or stop, restart and log out Jarvis. ' +
    'Everyone else can ask questions.\n' +
    `${code('jarvis admin')} shows the owner and the admins in a private chat, and how many they are in a group. The owner also sees since when each one is an admin, and the last save.\n` +
    `${code('jarvis admin add @user')} makes someone an admin; a phone number with its country code works too.\n` +
    `${code('jarvis admin remove @user')} takes it away.\n` +
    `The owner is the ${code('JARVIS_OWNER')} setting. Without it, the first person to send ${code('jarvis admin claim')} in a private chat becomes the owner.`,
  scope: { admin: true },
  takes: (args) => !args.length || ['list', 'add', 'remove', 'claim'].includes(args[0].toLowerCase()),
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
      if (!person) return `I need one mention or one phone number with its country code, such as ${code(`jarvis admin ${sub} +40 712 345 678`)}.`;
      // A group reads who is meant in the message this one quotes, and does not get the phone number.
      const who = ctx.level === 'private' ? b(friendlyId(person)) : 'This person';
      if (ctx.admins.isOwner(person)) return `${who} is the owner, and has every right an admin has.`;
      if (sub === 'add') {
        if (ctx.isSelf(person)) return 'Jarvis cannot be its own admin.';
        return ctx.admins.add(person) ? `${who} is now an admin.` : `${who} is already an admin.`;
      }
      return ctx.admins.remove(person) ? `${who} is no longer an admin.` : `${who} is not an admin.`;
    }
    return undefined;

  },
};
