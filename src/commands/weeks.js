import { b, code, esc } from '../core/format.js';
import { buildWeeks, weekdayOf } from '../kb/calendar.js';
import { previewText, rangeText, sentence, slotText } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';
import { parseDate } from '../kb/when.js';

const EXAMPLE = code('jarvis weeks 05.10.2026 14 21.12-03.01');
const MAX_WEEKS = 60;

/**
 * `05.10.2026 14 21.12-03.01`: the first Monday, how many weeks, and the breaks. A break without a year is
 * the one that comes after the first Monday.
 *
 * @returns {import('../kb/types.js').Calendar | import('../kb/words.js').Said}  What is wrong, as a sentence, when it cannot be read.
 */
function readWeeks(args, today) {
  const day = (text, from) => {
    const read = parseDate(text ?? '', { today: from });
    return read.ok ? read.date : '';
  };
  const first = day(args[0], today);
  if (!first) return [`I do not understand the day ${code(esc(args[0]))}.`, `Nu înțeleg ziua ${code(esc(args[0]))}.`];
  if (weekdayOf(first) !== 1) return ['The first day has to be a Monday.', 'Prima zi trebuie să fie luni.'];
  const count = /^\d+$/.test(args[1] ?? '') ? Number(args[1]) : 0;
  if (count < 1 || count > MAX_WEEKS) {
    return [`After the first Monday write how many weeks there are, from 1 to ${MAX_WEEKS}.`, `După prima zi de luni scrie câte săptămâni sunt, de la 1 la ${MAX_WEEKS}.`];
  }
  const breaks = args.slice(2).map((range) => {
    const [from, to = from] = range.split(/[-\u2010-\u2015\u2212]/).map((text) => day(text, first)); // phones write long dashes
    return { from, to };
  });
  if (!breaks.every((x) => x.from && x.to && x.from <= x.to)) {
    return [
      `Write a break as ${code('21.12-03.01')}, the first and the last free day, or as one day.`,
      `Scrie o pauză ca ${code('21.12-03.01')}, prima și ultima zi liberă, sau ca o singură zi.`,
    ];
  }
  if (new Set(breaks.map((x) => x.from)).size < breaks.length) return ['Two breaks start on the same day. Write them as one.', 'Două pauze încep în aceeași zi. Scrie-le ca una singură.'];
  return { weeks: buildWeeks(first, count, breaks), breaks };
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'weeks',
  summary: ['Number the weeks, or show their dates.', 'Numerotează săptămânile sau arată datele fiecăreia.'],
  details: [
    'For schools and teams that count their weeks. With numbers, everybody can ask about "week 7", and you can save something for it.\n' +
      `${EXAMPLE} numbers them: the first Monday, how many weeks, and the breaks. A week that is free from Monday to Friday gets no number.\n` +
      `${code('jarvis weeks')} alone shows the dates of each week.`,
    'Pentru școli și echipe care își numără săptămânile. Cu numere, oricine poate întreba de "săptămâna 7" și poți salva ceva pentru ea.\n' +
      `${EXAMPLE} le numerotează: prima zi de luni, câte săptămâni și pauzele. O săptămână liberă de luni până vineri nu primește număr.\n` +
      `${code('jarvis weeks')}, fără nimic după, arată datele fiecărei săptămâni.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length || /^\d/.test(args[0]),
  meant: /^(?:saptaman(?:i|ile)|numeroteaza saptamanile|number the weeks|numerotarea saptamanilor)$/,
  run: ({ args, rest, say, kb: { editor, cal, labelOf } }) => {
    // One number asks for the dates of that week.
    const one = args.length === 1 && cal().weeks.find((w) => String(w.n) === args[0]);
    if (one) return sentence(slotText({ type: 'week', weekFrom: one.n, weekTo: one.n }, cal()));
    if (args.length) {
      const read = readWeeks(args, cal().today);
      if (Array.isArray(read)) return `${say(...read)} ${say('Example:', 'Exemplu:')} ${EXAMPLE}.`;
      const plan = editor.proposeCalendar(read, `weeks ${rest}`);
      return plan.problems ? problemsText(plan.problems, cal()) : previewText(plan, cal(), labelOf);
    }
    const { weeks, breaks } = cal();
    if (!weeks.length) {
      return say(
        `The weeks are not numbered. To number them, write the first Monday, how many weeks there are and the breaks: ${EXAMPLE}.`,
        `Săptămânile nu sunt numerotate. Ca să le numerotezi, scrie prima zi de luni, câte săptămâni sunt și pauzele: ${EXAMPLE}.`,
      );
    }
    const lines = [
      ...weeks.map((w) => [w.monday, slotText({ type: 'week', weekFrom: w.n, weekTo: w.n }, cal())]),
      ...breaks.map((x) => [x.from, `${say('break:', 'pauză:')} ${rangeText(x.from, x.to, cal())}`]),
    ].sort(([x], [y]) => (x < y ? -1 : 1));
    return [b(say('Weeks', 'Săptămâni')), ...lines.map(([, text]) => `- ${text}`)].join('\n');
  },
};
