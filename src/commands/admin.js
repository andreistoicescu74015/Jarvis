import { b, i, code, bullet, esc } from '../core/format.js';
import { friendlyId } from '../core/people.js';
import { dayOf } from '../kb/calendar.js';
import { dayText } from '../kb/present.js';

/** The person a command names: an @mention (preferred), or a typed id or phone number (spaces allowed). */
function named(ctx) {
  const [mention, ...others] = ctx.mentions ?? [];
  if (others.length || (mention && ctx.args.some((arg) => /^\+?\d/.test(arg)))) return ''; // or the second one would be left out without a word
  const raw = mention ?? ctx.args.slice(1).join(' ');
  return raw ? ctx.resolveUser(raw) : '';
}

/** Since when somebody is an admin and when they saved last, so that the owner sees a role that nobody uses. */
function useOf({ id, at, used }, { kb, resolveUser, say }) {
  const day = (ms) => dayText(dayOf(ms), kb.cal());
  const saved = kb.kb.lastSaves().filter((s) => resolveUser(s.by) === resolveUser(id)).map((s) => s.at);
  const last = Math.max(...saved);
  const use = saved.length ? say(`last saved on ${day(last)}`, `a salvat ultima dată pe ${day(last)}`) : used ? say('has saved nothing yet', 'nu a salvat încă nimic') : say('has not written to me since', 'nu mi-a scris de atunci');
  return `${at ? say(`, admin since ${day(at)}`, `, admin din ${day(at)}`) : ''}, ${use}`;
}

function list(ctx) {
  const { say } = ctx;
  const all = ctx.admins.list();
  const title = `${b(say('Owner and admins', 'Proprietarul și adminii'))} ${i(`(${all.length})`)}`;
  if (ctx.level !== 'private') return `${title}\n${say('I show who they are only in a private chat.', 'Îi arăt doar în privat.')}`;
  const lines = all.map((a) => {
    const name = friendlyId(ctx.resolveUser(a.id) || a.id);
    // The id of an account whose number is hidden is what `admin remove` takes.
    const who = `${b(name)}${name.startsWith('+') ? '' : ` ${code(esc(a.id))}`}`;
    return `${who}${a.owner ? ` ${i(say('(owner)', '(proprietar)'))}` : ctx.isOwner && ctx.kb ? useOf(a, ctx) : ''}`;
  });
  const how = ctx.isOwner && say(
    `${code('jarvis admin add +40 712 345 678')} makes somebody an admin, and ${code('jarvis admin remove')} with the number takes the role away.`,
    `${code('jarvis admin add +40 712 345 678')} face pe cineva admin, iar ${code('jarvis admin remove')} cu numărul îi ia rolul.`,
  );
  return [title, bullet(lines), ...(how ? [how] : [])].join('\n');
}

/**
 * Show the admins, and let the owner change who they are. `claim` is the bootstrap: while Jarvis has no
 * owner, the dispatcher lets anyone run it, and it works only from a private chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'admin',
  summary: ['Show who the admins are. The owner adds and removes them.', 'Arată cine sunt adminii. Proprietarul îi adaugă și îi scoate.'],
  details: [
    'An admin saves and changes what I know, in every chat. So does the owner, who alone chooses the admins, deletes everything, and stops, restarts or unlinks me. Everybody else can ask.\n' +
      `${code('jarvis admin')} shows who they are in a private chat, and in a group only how many. The owner also sees since when each one is an admin, and the last save.\n` +
      `${code('jarvis admin add +40 712 345 678')}, or a mention in place of the number, makes somebody an admin. ${code('jarvis admin remove')} takes the role away, in the same way.\n` +
      `The owner is the ${code('JARVIS_OWNER')} setting. Without it, the first person to send ${code('jarvis admin claim')} in a private chat becomes the owner.`,
    'Un admin salvează și schimbă ce știu, în orice chat. La fel și proprietarul, singurul care alege adminii, șterge totul și mă oprește, mă repornește sau mă deconectează. Toți ceilalți pot întreba.\n' +
      `${code('jarvis admin')}, trimis în privat, arată cine sunt adminii, iar trimis într-un grup arată doar câți sunt. Proprietarul vede și de când e fiecare admin și când a salvat ultima dată.\n` +
      `${code('jarvis admin add +40 712 345 678')}, sau o mențiune în locul numărului, face pe cineva admin. ${code('jarvis admin remove')} îi ia rolul, în același fel.\n` +
      `Proprietarul e cel din setarea ${code('JARVIS_OWNER')}. Fără ea, primul care trimite ${code('jarvis admin claim')} în privat devine proprietar.`,
  ],
  scope: { admin: true },
  takes: (args) => !args.length || ['list', 'add', 'remove', 'claim'].includes(args[0].toLowerCase()),
  run: (ctx) => {
    const { say } = ctx;
    const sub = (ctx.args[0] ?? '').toLowerCase();

    if (sub === 'claim') {
      if (ctx.isOwner) return say('You are the owner already.', 'Rolul de proprietar e deja al tău.');
      if (ctx.admins.hasOwner()) return say('I have an owner already.', 'Am deja un proprietar.');
      if (ctx.level !== 'private') return say(`To become the owner, send me ${code('jarvis admin claim')} in a private chat.`, `Ca să iei rolul de proprietar, trimite-mi ${code('jarvis admin claim')} în privat.`);
      if (!ctx.admins.claim()) return say('I have an owner already.', 'Am deja un proprietar.');
      return say(`You are now the owner. ${code('jarvis help')} shows what you can do.`, `Acum rolul de proprietar e al tău. ${code('jarvis ajutor')} arată ce poți face.`);
    }

    if (!sub || sub === 'list') return list(ctx);

    if (!ctx.isOwner) return say('Only the owner can add or remove admins.', 'Doar proprietarul poate adăuga sau scoate admini.');
    const person = named(ctx);
    if (!person) {
      const example = code(`jarvis admin ${sub} +40 712 345 678`);
      return say(`Name one person: a mention or a phone number with its country code, such as ${example}.`, `Scrie câte o persoană pe mesaj: o mențiune sau un număr de telefon cu prefixul țării, de exemplu ${example}.`);
    }
    // A group reads who is meant in the message this one quotes, and does not get the phone number.
    const who = ctx.level === 'private' ? b(friendlyId(person)) : say('This person', 'Această persoană');
    if (ctx.admins.isOwner(person)) return say(`${who} is the owner, and can do all that an admin can.`, `${who} e proprietarul și poate face tot ce poate un admin.`);
    if (sub === 'remove') {
      return ctx.admins.remove(person) ? say(`${who} is no longer an admin.`, `${who} nu mai e admin.`) : say(`${who} is not an admin.`, `${who} nu e admin.`);
    }
    if (ctx.isSelf(person)) return say('I cannot be my own admin.', 'Nu pot fi propriul meu admin.');
    // The id of an account is passed on, because its number can have a new holder. A typed number is not: Jarvis may know it
    // from an earlier holder.
    const typed = ctx.mentions?.[0] ?? ctx.args[1];
    const isAccount = typed.endsWith('@lid');
    if (!ctx.admins.add(person, isAccount ? typed : person)) return say(`${who} is an admin already.`, `${who} e deja admin.`);
    const ifHidden = ctx.mentions?.length || isAccount ? '' : say(
      ` If it does not although the number is right, WhatsApp hides the number from me: remove the number with ${code('jarvis admin remove')}, then add them with a mention, in a group.`,
      ` Dacă nu vede, deși numărul e bun, WhatsApp îmi ascunde numărul: scoate numărul cu ${code('jarvis admin remove')}, apoi adaugă persoana cu o mențiune, într-un grup.`,
    );
    return say(
      `${who} is now an admin. I never write first, so ask them to send me ${code('jarvis help')} in a private chat: when the number is right, it shows what an admin can do.${ifHidden}`,
      `${who} e acum admin. Eu nu scriu niciodată primul, așa că roagă persoana să îmi trimită ${code('jarvis ajutor')} în privat: dacă numărul e bun, vede acolo ce poate face un admin.${ifHidden}`,
    );
  },
};
