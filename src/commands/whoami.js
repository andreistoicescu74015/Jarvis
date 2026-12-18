import { b, i, code, esc } from '../core/format.js';
import { misuse } from '../core/reply.js';

/** A readable id for a sender: the phone number for a WhatsApp user, else the bare user part. */
function friendlyId(sender) {
  const s = String(sender || 'unknown');
  if (!s.includes('@')) return s; // already friendly (e.g. the CLI 'cli-user')
  const user = s.split('@')[0].split(':')[0]; // drop the domain and any :device suffix
  return s.includes('@s.whatsapp.net') ? `+${user}` : user; // a phone JID -> +number; a LID -> bare id
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'whoami',
  summary: 'Show who you are; admins can also look a person up.',
  usage: 'jarvis whoami | whoami <@user|number> | whoami forget <@user|number>',
  man:
    `${code('jarvis whoami')} shows who you are and the id Jarvis knows you by - the value for the ${code('JARVIS_OWNER')} setting.\n` +
    `${code('jarvis whoami @user')} (a phone number with its country code works too) resolves someone else to that id. Admins only.\n` +
    `${code('jarvis whoami forget @user')} drops what Jarvis learned about them, for a number that changed hands; it is learned again from their next message. Only for the owner.`,
  params: [{ name: 'person', desc: 'an @mention or phone number to look up (admins only); omit to show yourself' }],
  run: (ctx) => {
    const forget = (ctx.args[0] ?? '').toLowerCase() === 'forget';
    const named = forget ? undefined : (ctx.mentions?.[0] ?? (ctx.args[0] || undefined));
    // Anyone may ask about themselves, an admin about someone else. The stored ids decide who is recognized
    // as an admin, so only the owner may drop them.
    if (forget && !ctx.isOwner) return 'Not allowed: only the owner can do that.';
    if (named && !ctx.isAdmin) return 'Not allowed: admins only.';
    // Maintenance escape hatch: drop a person's stored identity mapping (see the identity store's
    // self-heal - this is the manual counterpart). Typed-only on purpose (not offered as an AI tool
    // param): it is a rare repair action, and the person token follows right after.
    if (forget) {
      if (typeof ctx.forgetIdentity !== 'function') return 'Identity management is unavailable here.';
      const target = ctx.mentions?.[0] ?? (ctx.args[1] || '');
      if (!target) return misuse(`Usage: ${code('jarvis whoami forget <@user|number>')}`);
      return ctx.forgetIdentity(target)
        ? `Forgot the stored identity mapping for ${b(friendlyId(String(target)))} - it will be re-learned from their next message.`
        : 'Nothing stored for that person.';
    }
    // With an argument, resolve an @mention or typed number to the id Jarvis stores and matches against.
    if (named) {
      const id = ctx.resolveUser(named);
      if (!id) return misuse(`Usage: ${code('jarvis whoami <@user|number>')}`);
      return `${b(friendlyId(id))} - id ${code(esc(id))}.`;
    }
    const suffix = ctx.isOwner ? ` ${i('(owner)')}` : ctx.isAdmin ? ` ${i('(admin)')}` : '';
    // Show the friendly form for readability AND the canonical id (the JID, copy-pasteable in inline
    // code) - the value for JARVIS_OWNER, mirroring the person-lookup line above.
    return `You are ${b(friendlyId(ctx.sender))}${suffix} - id ${code(esc(ctx.sender))}.`;
  },
};
