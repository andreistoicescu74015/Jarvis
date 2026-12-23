import { b, i, code, esc } from '../core/format.js';
import { friendlyId } from '../core/people.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'whoami',
  summary: 'Show who you are; admins can also look a person up.',
  usage: 'jarvis whoami | whoami <@user|number>',
  details:
    `${code('jarvis whoami')} shows who you are and the id Jarvis knows you by. In a private chat that is your phone number, or an id that ends in ${code('@lid')} when WhatsApp hides the number. ` +
    `Either one is the value for the ${code('JARVIS_OWNER')} setting.\n` +
    `${code('jarvis whoami @user')} (a phone number with its country code works too) shows the same about somebody else. Admins only.`,
  takes: (args) => !args.length || /^[@+\d]/.test(args[0]),
  run: (ctx) => {
    const named = ctx.mentions?.[0] ?? ctx.args.join(' ');
    if (named && !ctx.isAdmin) return 'Not allowed: admins only.';
    // With an argument, resolve an @mention or typed number to the id Jarvis stores and matches against.
    if (named) {
      const id = ctx.resolveUser(named);
      if (!id) return `I need a mention or a phone number with its country code, such as ${code('jarvis whoami +40 712 345 678')}.`;
      // A group has the id in the mention or in the message already, but maybe not the phone number behind it.
      const given = ctx.level !== 'private' && (ctx.mentions?.[0] ?? (named.endsWith('@lid') && named));
      if (given && friendlyId(given).startsWith('+')) return 'I show that phone number only in a private chat.';
      const shown = given || id;
      return `${b(friendlyId(shown))} - id ${code(esc(shown))}.`;
    }
    const suffix = ctx.isOwner ? ` ${i('(owner)')}` : ctx.isAdmin ? ` ${i('(admin)')}` : '';
    // Show the friendly form for readability AND the canonical id (the JID, copy-pasteable in inline
    // code) - the value for JARVIS_OWNER, mirroring the person-lookup line above. In a private chat that is the
    // phone number when it is known; a group gets the id it has already.
    const me = (ctx.level === 'private' && ctx.resolveUser(ctx.sender)) || ctx.sender;
    return `You are ${b(friendlyId(me))}${suffix} - id ${code(esc(me))}.`;
  },
};
