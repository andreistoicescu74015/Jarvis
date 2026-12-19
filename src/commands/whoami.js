import { b, i, code, esc } from '../core/format.js';
import { friendlyId } from '../core/people.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'whoami',
  summary: 'Show who you are; admins can also look a person up.',
  usage: 'jarvis whoami | whoami <@user|number> | whoami forget <@user|number>',
  details:
    `${code('jarvis whoami')} shows who you are and the id Jarvis knows you by - the value for the ${code('JARVIS_OWNER')} setting.\n` +
    `${code('jarvis whoami @user')} (a phone number with its country code works too) resolves someone else to that id. Admins only.\n` +
    `${code('jarvis whoami forget @user')} drops what Jarvis learned about them, for a number that changed hands; it is learned again from their next message. Only for the owner.`,
  takes: (args) => !args.length || args[0].toLowerCase() === 'forget' || /^[@+\d]/.test(args[0]),
  run: (ctx) => {
    const forget = (ctx.args[0] ?? '').toLowerCase() === 'forget';
    const named = forget ? undefined : (ctx.mentions?.[0] ?? (ctx.args.join(' ') || undefined));
    // Anyone may ask about themselves, an admin about someone else. The stored ids decide who is recognized
    // as an admin, so only the owner may drop them.
    if (forget && !ctx.isOwner) return 'Not allowed: only the owner can do that.';
    if (named && !ctx.isAdmin) return 'Not allowed: admins only.';
    // Maintenance escape hatch: drop a person's stored identity mapping (see the identity store's
    // self-heal - this is the manual counterpart).
    if (forget) {
      if (!ctx.forgetIdentity) return "I can't do that here.";
      const target = ctx.mentions?.[0] ?? ctx.args.slice(1).join(' ');
      if (!target) return `I need a mention or a phone number with its country code, such as ${code('jarvis whoami forget +40 712 345 678')}.`;
      return ctx.forgetIdentity(target)
        ? `Forgot the stored identity mapping for ${b(friendlyId(String(target)))} - it will be re-learned from their next message.`
        : 'Nothing stored for that person.';
    }
    // With an argument, resolve an @mention or typed number to the id Jarvis stores and matches against.
    if (named) {
      const id = ctx.resolveUser(named);
      if (!id) return `I need a mention or a phone number with its country code, such as ${code('jarvis whoami +40 712 345 678')}.`;
      return `${b(friendlyId(id))} - id ${code(esc(id))}.`;
    }
    const suffix = ctx.isOwner ? ` ${i('(owner)')}` : ctx.isAdmin ? ` ${i('(admin)')}` : '';
    // Show the friendly form for readability AND the canonical id (the JID, copy-pasteable in inline
    // code) - the value for JARVIS_OWNER, mirroring the person-lookup line above.
    return `You are ${b(friendlyId(ctx.sender))}${suffix} - id ${code(esc(ctx.sender))}.`;
  },
};
