import { b, code, page } from '../core/format.js';
import { canonicalKey } from '../kb/edit.js';
import { toKey } from '../kb/fold.js';
import { friendlyId } from '../core/people.js';
import { entriesText, historyText } from '../kb/present.js';

const PAGE = 20; // entries in one listing. That of a subject is whole, because the line under a cut one could only name the same subject again.

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'list',
  summary: ['Show what is saved, with its numbers, and how it has changed.', 'Arată ce e salvat, cu numere, și cum s-a schimbat.'],
  details: [
    `${code('jarvis list')} shows the newest entries, each with its number, and ${code('jarvis list atlas')} those of one name.\n` +
      `${code('jarvis list #12')} shows how one entry has changed since it was added, and in a private chat also who changed it.`,
    `${code('jarvis list')} arată cele mai noi informații, fiecare cu numărul ei, iar ${code('jarvis list atlas')} pe cele de la un nume.\n` +
      `${code('jarvis list #12')} arată cum s-a schimbat una de când a fost adăugată, iar în privat și cine a schimbat-o.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  // "List birou nou" is a name of two words, and "list the deadlines" a question.
  takes: (args, { isName }) => args.length <= 1 || isName(args.join(' ').split('/')[0].trim()),
  meant: /^(?:history|istoric\w*|(?:show|list) (?:me )?(?:everything|all)|arata(?:-mi)? tot(?:ul)?|(?:all|toate) (?:entries|informatiile)|entries|lista|(?:ce|what) (?:e|este|is) salvat|what is saved)$/,
  run: (ctx) => {
    const { say } = ctx;
    const { kb, cal } = ctx.kb;
    const typed = ctx.args.join(' ');
    const number = /^#?(\d+)$/.exec(typed);
    if (number) {
      const it = `#${number[1]}`;
      const versions = kb.history(Number(number[1]));
      if (!versions.length) return say(`There is no ${code(it)}. ${code('jarvis list')} shows the numbers.`, `Nu există ${code(it)}. ${code('jarvis list')} arată numerele.`);
      return [`${b(say(`History of ${it}`, `Istoric pentru ${it}`))} ${code(versions[0].key)}`, historyText(versions, cal(), ctx.level === 'private' ? (id) => friendlyId(ctx.resolveUser(id)) : undefined)].join('\n');
    }
    const key = canonicalKey(toKey(typed), kb);
    const under = kb.heads().filter((e) => !key || e.key === key || e.key.startsWith(`${key}/`));
    const all = under.length ? under : kb.heads().filter((e) => key.length > 2 && e.key.split(/[/-]/).includes(key)); // "birou" is a word of "birou-nou"
    if (!all.length) {
      if (!key) return say('Nothing is saved yet.', 'Încă nu e nimic salvat.');
      const gone = kb.retired(key).map((e) => code(`jarvis list #${e.lineage}`));
      if (gone.length) {
        return say(
          `Nothing is saved under ${code(key)} any more. What was there: ${gone.join(', ')}.`,
          `Nu mai e nimic salvat la ${code(key)}. Ce era acolo: ${gone.join(', ')}.`,
        );
      }
      return say(
        `Nothing is saved under ${code(key)}. To ask about it, leave out ${code('list')}: ${code(`jarvis ${key}`)}.`,
        `Nu e nimic salvat la ${code(key)}. Ca să întrebi, scrie fără ${code('list')}: ${code(`jarvis ${key}`)}.`,
      );
    }
    const { shown, hidden } = page(all.reverse(), { limit: key ? all.length : PAGE });
    const out = [b(`${say('Saved', 'Informații salvate')} (${all.length})`), entriesText(shown, cal())];
    if (key) out.push(say(`${code(`jarvis list #${shown[0].lineage}`)} shows how the first one has changed.`, `${code(`jarvis list #${shown[0].lineage}`)} arată cum s-a schimbat prima.`));
    if (hidden) {
      const subjects = [...new Set(all.map((e) => e.key.split('/')[0]))].sort();
      const example = code(`jarvis list ${subjects[0]}`);
      out.push(say(
        `The newest ${shown.length}. To see the rest, name one, such as ${example}: ${subjects.join(', ')}.`,
        `Cele mai noi ${shown.length}. Ca să vezi restul, spune un nume, de exemplu ${example}: ${subjects.join(', ')}.`,
      ));
    }
    return out.join('\n');
  },
};
