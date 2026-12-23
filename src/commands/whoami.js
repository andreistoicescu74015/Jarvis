import { b, i, code, esc } from '../core/format.js';
import { friendlyId } from '../core/people.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'whoami',
  summary: ['Show who you are to me, or who somebody else is.', 'Arată cine ești pentru mine sau cine e altcineva.'],
  details: [
    `Shows whether you are the owner or an admin, and your id. In a private chat the id is your phone number, or a number that ends in ${code('@lid')} when WhatsApp hides it. Either one can be the ${code('JARVIS_OWNER')} setting.\n` +
      `${code('jarvis whoami +40 712 345 678')}, or a mention in place of the number, shows the same about somebody else. Only admins can do that.`,
    `Arată dacă ești proprietarul sau un admin și ce id ai. În privat, id-ul e numărul tău de telefon sau, când WhatsApp îl ascunde, un număr care se termină în ${code('@lid')}. Oricare din ele poate fi setarea ${code('JARVIS_OWNER')}.\n` +
      `${code('jarvis whoami +40 712 345 678')}, sau o mențiune în locul numărului, arată același lucru despre altcineva. Doar adminii pot face asta.`,
  ],
  takes: (args) => !args.length || /^[@+\d]/.test(args[0]),
  run: (ctx) => {
    const { say } = ctx;
    const named = ctx.mentions?.[0] ?? ctx.args.join(' ');
    if (named && !ctx.isAdmin) return say('Only my admins can look somebody else up.', 'Doar adminii mei pot vedea cine e altcineva.');
    // With an argument, resolve an @mention or typed number to the id Jarvis stores and matches against.
    if (named) {
      const id = ctx.resolveUser(named);
      if (!id) {
        return say(
          `Name one person: a mention or a phone number with its country code, such as ${code('jarvis whoami +40 712 345 678')}.`,
          `Numește o persoană: o mențiune sau un număr de telefon cu prefixul țării, de exemplu ${code('jarvis whoami +40 712 345 678')}.`,
        );
      }
      // A group has the id in the mention or in the message already, but maybe not the phone number behind it.
      const given = ctx.level !== 'private' && (ctx.mentions?.[0] ?? (named.endsWith('@lid') && named));
      if (given && friendlyId(given).startsWith('+')) return say('I show that phone number only in a private chat.', 'Arăt numărul acela de telefon doar în privat.');
      const shown = given || id;
      return `${b(friendlyId(shown))}. Id: ${code(esc(shown))}.`;
    }
    const role = ctx.isOwner ? ` ${i(say('(owner)', '(proprietar)'))}` : ctx.isAdmin ? ` ${i('(admin)')}` : '';
    // Show the friendly form for readability AND the canonical id (the JID, copy-pasteable in inline
    // code) - the value for JARVIS_OWNER, mirroring the person-lookup line above. In a private chat that is the
    // phone number when it is known; a group gets the id it has already.
    const me = (ctx.level === 'private' && ctx.resolveUser(ctx.sender)) || ctx.sender;
    const can = role ? '' : say(' You can ask me, but not change what I know.', ' Mă poți întreba, dar nu poți schimba ce știu.');
    return `${say('You are', 'Ești')} ${b(friendlyId(me))}${role}.${can} ${say('Your id:', 'Id-ul tău:')} ${code(esc(me))}.`;
  },
};
