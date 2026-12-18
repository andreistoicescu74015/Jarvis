import { b, code, i, page } from '../core/format.js';
import { misuse } from '../core/reply.js';
import { buildWeeks, weekdayOf } from '../kb/calendar.js';
import { toKey } from '../kb/fold.js';
import { entriesText, historyText, previewText, problemsText, slotText } from '../kb/present.js';
import { parseDate } from '../kb/when.js';

const PAGE = 20; // entries in one listing

const WEEKS_USAGE = 'jarvis anunt saptamani <prima luni> <câte> [<pauză>-<până la> ...]';

/** `28.09.2026 14 21.12-10.01`: the first Monday, how many weeks, and the breaks. */
function readWeeks(args, today) {
  const day = (text) => {
    const read = parseDate(text, { today });
    return read.ok ? read.date : '';
  };
  const first = day(args[0]);
  const count = Number(args[1]);
  const breaks = args.slice(2).map((range) => {
    const [from, to] = range.split('-').map(day);
    return { from, to };
  });
  const ok = first && weekdayOf(first) === 1 && count >= 1 && count <= 30 && breaks.every((x) => x.from && x.to && x.from <= x.to);
  return ok ? buildWeeks(first, count, breaks) : undefined;
}

function weeks(ctx) {
  const { kb, cal } = ctx.kb;
  if (ctx.args.length > 1) {
    const read = readWeeks(ctx.args.slice(1), cal().today);
    if (!read) return misuse(`Scrie ${code(WEEKS_USAGE)}, de exemplu ${code('jarvis anunt saptamani 28.09.2026 14 21.12-10.01')}. Prima zi trebuie să fie luni.`);
    kb.setWeeks(read);
  }
  const known = kb.weeks();
  if (!known.length) return `Nu am încă un calendar al săptămânilor. Scrie ${code(WEEKS_USAGE)}.`;
  return [b('Săptămânile'), ...known.map((w) => `- ${slotText({ type: 'week', weekFrom: w.n, weekTo: w.n }, cal())}`)].join('\n');
}

function list(ctx) {
  const { kb, cal } = ctx.kb;
  const typed = ctx.args[1] ?? '';
  const number = /^#(\d+)$/.exec(typed);
  if (number) {
    const versions = kb.history(Number(number[1]));
    if (!versions.length) return `Nu există ${code(typed)}.`;
    return [`${b(`Istoricul ${typed}`)} ${code(versions[0].key)}`, historyText(versions, cal())].join('\n');
  }
  const key = toKey(typed);
  const all = kb.heads().filter((e) => !key || e.key === key || e.key.startsWith(`${key}/`));
  if (!all.length) return 'Nu am niciun anunț aici.';
  const { shown, hidden } = page(all.reverse(), { limit: PAGE });
  const out = [b(`Anunțuri (${all.length})`), entriesText(shown, cal())];
  if (hidden) out.push(i(`Cele mai noi ${shown.length}. Restrânge cu ${code('jarvis anunt lista atlas')}.`));
  return out.join('\n');
}

/**
 * Edit the knowledge base. Nothing is written here: the statements are shown back, and `jarvis da`
 * from the same person in the same chat saves them.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'anunt',
  summary: 'Admin: adaugă, schimbă sau retrage anunțuri.',
  usage: 'jarvis anunt <instrucțiuni> | anunt lista [<subiect>|#<număr>] | anunt undo | anunt saptamani [...]',
  man:
    'Scrie instrucțiunile pe rândurile de sub comandă. Jarvis îți arată ce a înțeles și salvează abia după ce răspunzi ' +
    `${code('jarvis da')}.\n` +
    `${code('add atlas/sedinta')} adaugă, ${code('update')} schimbă, ${code('move')} mută data sau locul, ${code('fix')} corectează o greșeală, ` +
    `${code('cancel')} anulează, ${code('retire')} scoate din răspunsuri.\n` +
    `După subiect pui câmpuri, câte unul pe rând: ${code('when: vin 20.11 14:00-16:00')}, ${code('where: sala A02')}, ${code('for: 321, 322/1')}, ` +
    `${code('text: ...')}, ${code('url: Calendar = https://...')}, ${code('certainty: tentative')}, ${code('until: 22.01')}, ${code('points: 10')}.\n` +
    `Data poate fi și ${code('week 13-14')}, ${code('every fri 16:00-18:00')} sau ${code('tbd')}. Câmpul ${code('was:')} oprește schimbarea dacă valoarea veche nu este cea pe care o știi.\n` +
    `${code('alias atlas')} cu ${code('to: proiectul nou')} îi dă subiectului încă un nume.\n` +
    `${code('jarvis anunt lista atlas')} arată anunțurile cu numărul lor, iar ${code('update #12')} îl schimbă pe acela.\n` +
    `${code('jarvis anunt undo')} anulează ultima salvare.\n` +
    `${code('jarvis anunt saptamani 28.09.2026 14 21.12-10.01')} fixează calendarul: prima luni, numărul de săptămâni și pauzele.`,
  scope: { admin: true },
  requires: ['kb'],
  confirm: true, // the AI translator never edits the knowledge base on its own
  params: [{ name: 'text', variadic: true, desc: 'the statements, or lista / undo / saptamani' }],
  run: (ctx) => {
    const { editor, cal, labelOf } = ctx.kb;
    const sub = (ctx.args[0] ?? '').toLowerCase();
    if (!sub) return `Scrie anunțul pe rândurile de sub comandă. ${code('jarvis man anunt')} arată cum.`;
    if (sub === 'saptamani') return weeks(ctx);
    if (sub === 'lista') return list(ctx);
    if (sub === 'undo') {
      const { undone, problems } = editor.undo();
      return problems ? problemsText(problems, cal()) : `${b('Am anulat ultima salvare:')}\n${undone.source}`;
    }
    const { steps, problems } = editor.propose(ctx.rest);
    return problems ? problemsText(problems, cal()) : previewText(steps, cal(), labelOf);
  },
};
