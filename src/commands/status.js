import { readFileSync } from 'node:fs';
import { b, bullet, code, i, page } from '../core/format.js';
import { PAGES } from '../core/pages.js';
import { friendlyId } from '../core/people.js';
import { byDay, current, during } from '../kb/answer.js';
import { addDays, dayOf } from '../kb/calendar.js';
import { dayText, slotText } from '../kb/present.js';
import { changesText, savesOf, savesText, shortName } from '../kb/report.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

const DAYS = 14; // as many as there are daily copies
const SOON = 3; // days ahead
const NAMED = 3; // entries of these days that are named

const since = () => Date.now() - DAYS * 86_400_000;

/** What the others saved lately, newest first. */
const savesOfOthers = (ctx) => savesOf(ctx.kb.kb.batchesSince(since()).filter((s) => !ctx.admins.isOwner(s.by)), ctx.kb.kb);

/** How the texts of the report show people and days. */
const shownAs = ({ kb, say, lang, resolveUser }) => ({ today: kb.cal().today, lang, say, nameOf: (id) => friendlyId(resolveUser(id)) });

/** @type {Record<string, import('../kb/words.js').Said>} */
const PROBLEMS = {
  refused: ['GitHub refuses the token, which may have expired', 'GitHub refuză tokenul, care poate a expirat'],
  'used up': ['the credits of this month are used up', 'creditele de luna aceasta s-au terminat'],
  unreachable: ['GitHub Copilot cannot be reached', 'GitHub Copilot nu răspunde'],
};

/** What waits for the owner, starting with what can be settled from the phone. */
function alerts(ctx, words) {
  const { say } = ctx;
  const { kb, labelOf } = ctx.kb;
  const cal = ctx.kb.cal();
  const { today } = cal;
  const out = [];
  const saved = new Set(kb.lastSaves().map((s) => ctx.resolveUser(s.by))); // also before `used` was recorded
  for (const { id, at, used } of ctx.admins.list()) {
    if (used || saved.has(ctx.resolveUser(id)) || !(at < since())) continue;
    const who = friendlyId(id);
    const typed = ctx.resolveUser(who) === ctx.resolveUser(id) ? who : id; // the id of an account needs its ending
    const day = dayText(dayOf(at), cal);
    const remove = code(`jarvis admin remove ${typed}`);
    out.push(say(`${b(who)} has been an admin since ${day} and has not written to me since. If the number is wrong: ${remove}`, `${b(who)} e admin din ${day} și nu mi-a scris de atunci. Dacă numărul e greșit: ${remove}`));
  }
  const unsure = current(kb, today).filter((e) => e.status === 'active' && e.certainty === 'tentative');
  const { shown, hidden } = page(byDay(during(unsure, { from: today, to: addDays(today, SOON) }, cal), today, cal), { limit: NAMED });
  if (shown.length) {
    const lines = shown.map((e) => `#${e.lineage} ${shortName(labelOf(e.key))}, ${slotText(e.when[0], cal)}`);
    if (hidden) lines.push(say(`and ${hidden} more`, `și încă ${hidden}`));
    const how = `${code(`jarvis save update #${shown[0].lineage}`)} ${say('with', 'cu')} ${code('certainty: confirmed')} ${say('on the next line', 'pe rândul următor')}`;
    out.push(`${say(`In the next ${SOON} days, and saved as not confirmed:`, `În următoarele ${SOON} zile, dar salvat ca neconfirmat:`)} ${lines.join('; ')}. ${say('When it is certain:', 'Când e sigur:')} ${how}`);
  }
  if (ctx.server) {
    const day = ctx.server.lastCopy();
    const full = say('The disk of the server may be full.', 'Discul serverului poate fi plin.');
    if (!day) out.push(`${say('There is no daily copy of the data.', 'Nu există nicio copie zilnică a datelor.')} ${full}`);
    else if (day < addDays(today, -1)) out.push(`${say(`The last daily copy of the data is of ${dayText(day, cal)}.`, `Ultima copie zilnică a datelor e din ${dayText(day, cal)}.`)} ${full}`);
  }
  if (words.problem) {
    const why = say(...PROBLEMS[words.problem]);
    const how = words.problem === 'refused' ? say(` How to give me a new one: ${PAGES.plainWords}`, ` Cum îmi dai altul: ${PAGES.plainWords}`) : '';
    out.push(`${say(`Saving in plain words does not work: ${why}. The fixed form works.`, `Salvarea în cuvinte obișnuite nu merge: ${why}. Forma fixă merge.`)}${how}`);
  }
  return out;
}

/** What is saved and switched on. `words` is known only when the owner asks. */
function facts(ctx, words = {}) {
  const { say } = ctx;
  const { kb, draft, cal, labelOf } = ctx.kb;
  const { weeks, today } = cal();
  const others = ctx.admins.list().filter((a) => !a.owner).length;
  const commit = process.env.JARVIS_COMMIT?.slice(0, 7);
  const undated = words.asked ? current(kb, today).filter((e) => e.status === 'active' && e.when?.some((s) => s.type === 'tbd')) : [];
  const left = words.left === undefined ? '' : say(`, ${words.left}% of the credits of this month left`, `, ${words.left === 1 ? 'a' : 'au'} rămas ${words.left}% din creditele de luna aceasta`);
  const off = `${b(say('off', 'oprită'))}${words.asked ? `. ${say('How to switch it on:', 'Cum o pornești:')} ${PAGES.plainWords}` : ''}`;
  const plain = !draft ? off : words.problem ? b(say('not working', 'nu merge')) : `${b(say('on', 'pornită'))}${left}`;
  return [
    b(say('Status', 'Stare')),
    bullet([
      `${say('Entries:', 'Informații salvate:')} ${b(String(kb.heads().length))}`,
      ...(undated.length ? [`${say('Without a date:', 'Fără dată:')} #${undated[0].lineage} ${shortName(labelOf(undated[0].key))}${undated.length > 1 ? say(`, and ${undated.length - 1} more`, `, și încă ${undated.length - 1}`) : ''}`] : []),
      `${say('Admins, besides the owner:', 'Admini, în afară de proprietar:')} ${b(String(others))}`,
      `${say('Saving in plain words:', 'Salvarea în cuvinte obișnuite:')} ${plain}`,
      `${say('Numbered weeks:', 'Săptămâni numerotate:')} ${b(weeks.length ? `1-${weeks.at(-1).n}` : say('none', 'niciuna'))}`,
      `${say('Version:', 'Versiunea:')} ${b(version)}${commit ? ` (${commit})` : ''}`,
    ]),
  ].join('\n');
}

/**
 * What Jarvis holds and what is switched on. The owner also sees, in a private chat, what needs attention and what
 * the others saved: it names people, so nobody else gets it. Read-only.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'status',
  summary: ['Show how much is saved, what is switched on, and the version.', 'Arată cât e salvat, ce e pornit și versiunea.'],
  details: [
    'Counts the entries and the admins, and shows whether you can save in plain words, how the weeks are numbered, and which version runs.\n' +
      `In a private chat the owner also sees who saved what in the last ${DAYS} days, and before that what needs attention: an admin who was added ${DAYS} days ago and has never written to me, ` +
      `what takes place in the next ${SOON} days and is not confirmed, a daily copy that was not made, and saving in plain words when it does not work. ` +
      `${code('jarvis status changes')} shows the old and the new value of each change.`,
    'Numără informațiile salvate și adminii și arată dacă poți salva în cuvinte obișnuite, cum sunt numerotate săptămânile și ce versiune rulează.\n' +
      `În privat, proprietarul vede și cine ce a salvat în ultimele ${DAYS} zile, iar înainte de asta ce are nevoie de atenție: un admin adăugat acum ${DAYS} zile care nu mi-a scris niciodată, ` +
      `ce are loc în următoarele ${SOON} zile și nu e confirmat, o copie zilnică nefăcută și salvarea în cuvinte obișnuite când nu merge. ` +
      `${code('jarvis status changes')} arată valoarea veche și pe cea nouă la fiecare schimbare.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length || (args.length === 1 && /^changes?$/i.test(args[0])),
  meant: /^(?:(?:(?:what|which|ce) )?versi(?:on|une|unea)(?: .{0,20})?|settings|setari\w*|config\w*|uptime|health|(?:are you|esti) (?:up|ok|alive|pornit|online)|backups?|copii?(?: de siguranta| zilnice)?)$/,
  run: async (ctx) => {
    const { say } = ctx;
    const nobody = say(`Nobody else changed anything in the last ${DAYS} days.`, `Nimeni altcineva nu a schimbat nimic în ultimele ${DAYS} zile.`);
    const title = b(say(`Changed by others, last ${DAYS} days`, `Schimbat de alții, ultimele ${DAYS} zile`));
    const isAlone = ctx.isOwner && ctx.level === 'private';
    if (ctx.args.length) {
      if (!ctx.isOwner) return say('Only the owner can see that.', 'Doar proprietarul poate vedea asta.');
      if (!isAlone) return say('I show the changes only in a private chat.', 'Arăt schimbările doar în privat.');
      const saves = savesOfOthers(ctx);
      return saves.length ? `${title}\n${changesText(saves, ctx.kb.kb, shownAs(ctx))}` : nobody;
    }
    if (!isAlone) return `${facts(ctx)}${ctx.isOwner ? `\n${i(say('In a private chat I show you more.', 'În privat îți arăt mai multe.'))}` : ''}`;

    const words = { asked: true, ...(await ctx.server?.credits?.()) };
    const waiting = alerts(ctx, words);
    const saves = savesOfOthers(ctx);
    return [
      waiting.length ? `${b(say('Needs your attention', 'Are nevoie de atenția ta'))}\n${bullet(waiting)}` : '',
      saves.length
        ? `${title}\n${savesText(saves, ctx.kb.kb, shownAs(ctx))}\n${say(`${code('jarvis status changes')} shows the old and the new values.`, `${code('jarvis status changes')} arată valorile vechi și pe cele noi.`)}`
        : `${waiting.length ? '' : `${b(say('All is well.', 'Totul e bine.'))} `}${nobody}`,
      facts(ctx, words),
    ].filter(Boolean).join('\n\n');
  },
};
