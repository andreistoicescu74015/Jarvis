import { b, bullet, code, esc, mono } from '../core/format.js';
import { PAGES } from '../core/pages.js';
import { isLikeStatement, isStatement, statementsOf } from '../kb/draft.js';
import { doubtsText, droppedText, previewText, toCorrect } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';

/**
 * Plain words: the statements they became go the same way as typed ones. With `isAnswer` they answer the question that
 * Jarvis asked about a change, or correct the change that was shown. undefined: they are no such answer, and nobody
 * typed `save` before them.
 */
async function fromPlainWords(ctx, text, isAnswer) {
  const { say, lang } = ctx;
  const { editor, cal, labelOf, draft } = ctx.kb;
  const isWaiting = !!editor.waiting()?.steps && !isAnswer;
  const before = editor.drop(); // `yes` after this message must not save an older change
  const replaces = isWaiting && before.said?.at(-1).text !== text;
  const said = [...((isAnswer && before?.said) || []), { text }];
  const { source, own, questions = [], unreachable } = await draft(said);
  const keep = (shown) => editor.ask([...said.slice(0, -1), { text, shown }]);
  const nothing = [replaces && droppedText(lang)].filter(Boolean);
  const old = isAnswer && before?.source ? toCorrect(before.source, lang) : '';
  // When nothing came of the words, also because nobody read them, the question still waits, and not for longer.
  if (isAnswer && !old && before?.said && !source && !questions.length) editor.ask(before.said, before.expires);
  if (unreachable && old) {
    return `${say(
      'GitHub Copilot, which reads plain words for me, does not answer now, so I dropped the change. Nothing was saved.',
      'GitHub Copilot, care citește pentru mine cuvintele obișnuite, nu răspunde acum, așa că am renunțat la schimbare. Nu am salvat nimic.',
    )}\n${old}`;
  }
  if (unreachable) {
    const gone = say(
      `GitHub Copilot, which reads plain words for me, does not answer now, so nothing was saved. Try again later, or write it in the fixed form: ${code('jarvis help form')} shows it.`,
      `GitHub Copilot, care citește pentru mine cuvintele obișnuite, nu răspunde acum, așa că nu am salvat nimic. Încearcă mai târziu sau scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
    );
    return [gone, ...nothing].join('\n');
  }
  if (!source && questions.length) {
    keep(questions.join(' '));
    return [
      `${b(say('I need to know this first:', 'Am nevoie să știu întâi:'))}\n${bullet(questions.map(esc))}\n`,
      ...nothing,
      say(
        `Nothing is saved. Answer me, with my name first, or send the whole message again after ${code('jarvis save')}.`,
        `Nu am salvat nimic. Răspunde-mi, cu numele meu la început, sau trimite tot mesajul din nou după ${code('jarvis save')}.`,
      ),
    ].join('\n');
  }
  if (!source && old) return `${say('I did not understand what to correct, so I dropped the change. Nothing was saved.', 'Nu am înțeles ce să corectez, așa că am renunțat la schimbare. Nu am salvat nimic.')} ${old}`;
  if (!source && ctx.isAnswer) return undefined;
  if (!source) {
    return [say(
      `I found no change in your message, so nothing was saved. Try other words, or write it in the fixed form: ${code('jarvis help form')} shows it.`,
      `Nu am găsit nicio schimbare în mesajul tău, așa că nu am salvat nimic. Încearcă alte cuvinte sau scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
    ), ...nothing].join('\n');
  }
  const plan = editor.propose(source, { isDrafted: true, said: [...said.slice(0, -1), { text, shown: own }] });
  if (!plan.problems) return previewText({ ...plan, replaces, doubts: questions }, cal(), labelOf);
  // The problems name lines that their author has not seen, and `jarvis no` shows only those of a change that waits.
  return [questions.length ? doubtsText(questions, lang) : '', problemsText(plan.problems, cal(), source), ...nothing, toCorrect(source, lang)].filter(Boolean).join('\n\n');
}

/**
 * Edit the knowledge base. Nothing is written here: the statements are shown back, and `jarvis yes`
 * from the same person in the same chat saves them.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'save',
  summary: ['Save something new, or change what is saved.', 'Salvează ceva nou sau schimbă ce e salvat.'],
  details: ({ kb }) => {
    const how = kb?.draft
      ? [
        `Write it as you would tell a colleague. Begin with what it is about:\n${bullet(['New: a customer visit on 27 January, 11:00-13:00, in Room 2.', 'The Orion workshop moves to Thursday 21 January, same hours.', 'The Atlas meeting is not held on 15 January.', 'The customer visit is cancelled.', 'Take the customer visit out of the answers.'].map((x) => code(`jarvis save ${x}`)))}\nStart with New when it is not saved yet, and write the date, not "next Friday". The fixed form works too: ${code('jarvis help form')} shows it.`,
        `Scrie ca pentru un coleg. Spune întâi despre ce e vorba:\n${bullet(['Nou: vizita unui client pe 27 ianuarie, 11:00-13:00, în Sala 2.', 'Atelierul Orion se mută joi, 21 ianuarie, la aceleași ore.', 'Ședința Atlas nu se ține pe 15 ianuarie.', 'Vizita clientului se anulează.', 'Scoate vizita clientului din răspunsuri.'].map((x) => code(`jarvis save ${x}`)))}\nÎncepe cu Nou când nu e salvat încă și scrie data, nu "vinerea viitoare". Merge și forma fixă: ${code('jarvis ajutor form')} o arată.`,
      ]
      : [
        `Write it in the fixed form, with each part on its own line:\n${mono('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00-16:00\nwhere: Room 2')}\n${code('jarvis help form')} shows all of it.`,
        `Scrie în forma fixă, cu fiecare parte pe rândul ei:\n${mono('jarvis save\nadd atlas/ședință\nwhen: în fiecare vineri 14:00-16:00\nwhere: Sala 2')}\n${code('jarvis ajutor form')} o arată pe toată.`,
      ];
    return [
      `${how[0]}\n\nI show what I understood. Then ${code('jarvis yes')} saves it, and ${code('jarvis no')} drops it. ${code('jarvis undo')} takes back the last save.\n\n` +
        `Everybody who writes to me can read what is saved, so leave out passwords and private phone numbers. The other admins can see who changed what.${kb?.draft ? ' GitHub Copilot gets what you write in plain words. The fixed form goes there only when a mistake makes it look like plain words.' : ''}\n\nMore examples: ${kb?.draft ? PAGES.saving : PAGES.form}`,
      `${how[1]}\n\nÎți arăt ce am înțeles. Apoi ${code('jarvis da')} salvează, iar ${code('jarvis nu')} renunță. ${code('jarvis undo')} retrage ultima salvare.\n\n` +
        `Oricine îmi scrie poate citi ce e salvat, așa că nu scrie parole și numere private de telefon. Ceilalți admini pot vedea cine ce a schimbat.${kb?.draft ? ' Ce scrii în cuvinte obișnuite ajunge la GitHub Copilot. Forma fixă ajunge acolo doar dacă o greșeală o face să pară scrisă în cuvinte obișnuite.' : ''}\n\nMai multe exemple: ${kb?.draft ? PAGES.saving : PAGES.form}`,
    ];
  },
  scope: { admin: true },
  requires: ['kb'],
  // "Save it", about the change that waits, is no new one.
  takes: (args, { waits }) => !(waits && /^(?:it|this|that|asta|o)$/i.test(args.join(' '))),
  run: (ctx) => {
    const { say } = ctx;
    const { editor, cal, labelOf } = ctx.kb;
    const text = statementsOf(ctx.rest);
    const nothing = say('Nothing was saved.', 'Nu am salvat nimic.');
    if (!text) {
      return `${say(
        `Write after ${code('jarvis save')}, in the same message, what is new or what has changed. On a computer, Shift+Enter makes a new line. ${code('jarvis help save')} shows examples.`,
        `Scrie după ${code('jarvis save')}, în același mesaj, ce e nou sau ce s-a schimbat. Pe calculator, Shift+Enter face un rând nou. ${code('jarvis ajutor save')} îți dă exemple.`,
      )} ${nothing}`;
    }
    const isPlain = !isStatement(text, ctx.kb.kb);
    if (isPlain && ctx.kb.draft) {
      // A few words after a question of Jarvis are the answer to it, also with `save` before them, and "no, at 10:00"
      // after a change corrects it.
      const { said, steps } = editor.waiting() ?? {};
      const isAnswer = ctx.isAnswer || (!!said && (steps ? /^(?:no|nu|yes|da)\b/i.test(text) : text.split(/\s+/).length <= 4));
      return fromPlainWords(ctx, text, isAnswer);
    }
    // Without a model it can also be a statement with a slip in it. An ordinary sentence would only get a list of errors.
    const off = ctx.isOwner
      ? say(
        `I cannot read plain words yet. How to switch that on: ${PAGES.plainWords}\nUntil then, write it in the fixed form: ${code('jarvis help form')} shows it.`,
        `Încă nu pot citi cuvinte obișnuite. Cum pornești asta: ${PAGES.plainWords}\nPână atunci scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
      )
      : say(
        `I cannot read plain words here, because my owner has not switched that on. Write it in the fixed form: ${code('jarvis help form')} shows it.`,
        `Aici nu pot citi cuvinte obișnuite, pentru că proprietarul meu nu a pornit asta. Scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
      );
    const notRead = isPlain ? off : '';
    if (isPlain && !isLikeStatement(text)) return `${notRead} ${nothing}`;
    const plan = editor.propose(text);
    if (!plan.problems) return previewText(plan, cal(), labelOf);
    return [notRead, problemsText(plan.problems, cal(), text), plan.replaces && droppedText(ctx.lang)].filter(Boolean).join('\n');
  },
};
