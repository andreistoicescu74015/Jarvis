import { b, bullet, code, esc, mono } from '../core/format.js';
import { PAGES } from '../core/pages.js';
import { isLikeStatement, isStatement } from '../kb/draft.js';
import { copyable, doubtsText, previewText } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';

/** Plain words: the statements they became go the same way as typed ones. `jarvis no` shows them, to be corrected. */
async function fromPlainWords(ctx, text) {
  const { say } = ctx;
  const { editor, cal, labelOf, draft } = ctx.kb;
  const dropped = editor.drop(); // `yes` after this message must not save an older change
  const { source, questions = [], unreachable } = await draft(text);
  if (unreachable) {
    return say(
      `GitHub Copilot, which reads plain words for me, does not answer now, so nothing was saved. Try again later, or write it in the fixed form: ${code('jarvis help form')} shows it.`,
      `GitHub Copilot, care citește pentru mine cuvintele obișnuite, nu răspunde acum, așa că nu am salvat nimic. Încearcă mai târziu sau scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
    );
  }
  if (!source && questions.length) {
    const asked = bullet(questions.map(esc));
    return say(
      `${b('I need to know this first:')}\n${asked}\n\nNothing is saved. Send the whole message again after ${code('jarvis save')}, with the answer in it.`,
      `${b('Am nevoie să știu întâi:')}\n${asked}\n\nNu am salvat nimic. Trimite tot mesajul din nou după ${code('jarvis save')}, cu răspunsul în el.`,
    );
  }
  if (!source) {
    return say(
      `I found no change in your message, so nothing was saved. Try other words, or write it in the fixed form: ${code('jarvis help form')} shows it.`,
      `Nu am găsit nicio schimbare în mesajul tău, așa că nu am salvat nimic. Încearcă alte cuvinte sau scrie în forma fixă: ${code('jarvis ajutor form')} o arată.`,
    );
  }
  const plan = editor.propose(source, { isDrafted: true });
  if (!plan.problems) return previewText({ ...plan, replaces: dropped, doubts: questions }, cal(), labelOf);
  // The problems name lines that their author has not seen, and `jarvis no` shows only those of a change that waits.
  const lines = `${say('To correct it, change what is wrong in these lines and send them:', 'Ca să corectezi, schimbă ce e greșit în rândurile acestea și trimite-le:')}\n${mono(copyable(`jarvis save\n${source}`))}`;
  return [questions.length ? doubtsText(questions, ctx.lang) : '', problemsText(plan.problems, cal(), source), lines].filter(Boolean).join('\n\n');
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
        `Write it as you would tell a colleague, with the name first:\n${bullet(['New: a customer visit on 27 January, 11:00-13:00, in Room 2.', 'The Atlas meeting moves to Friday 15 January, 15:00-17:00.', 'The customer visit is cancelled.'].map((x) => code(`jarvis save ${x}`)))}\nStart with New when it is not saved yet, and write the date, not "next Friday". The fixed form works too: ${code('jarvis help form')} shows it.`,
        `Scrie ca pentru un coleg, cu numele la început:\n${bullet(['Nou: vizita unui client pe 27 ianuarie, 11:00-13:00, în Sala 2.', 'Ședința Atlas se mută vineri, 15 ianuarie, 15:00-17:00.', 'Vizita clientului se anulează.'].map((x) => code(`jarvis save ${x}`)))}\nÎncepe cu Nou când nu e salvat încă și scrie data, nu "vinerea viitoare". Merge și forma fixă: ${code('jarvis ajutor form')} o arată.`,
      ]
      : [
        `Write it in the fixed form, with each part on its own line:\n${mono('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00-16:00\nwhere: Room 2')}\n${code('jarvis help form')} shows all of it.`,
        `Scrie în forma fixă, cu fiecare parte pe rândul ei:\n${mono('jarvis save\nadd atlas/ședință\nwhen: în fiecare vineri 14:00-16:00\nwhere: Sala 2')}\n${code('jarvis ajutor form')} o arată pe toată.`,
      ];
    return [
      `${how[0]}\n\nI show what I understood. Then ${code('jarvis yes')} saves it, and ${code('jarvis no')} drops it. ${code('jarvis undo')} takes back the last save.\n\n` +
        `Everybody who writes to me can read what is saved, so leave out passwords and private phone numbers. The other admins can see who changed what.\n\nMore examples: ${PAGES.saving}`,
      `${how[1]}\n\nÎți arăt ce am înțeles. Apoi ${code('jarvis da')} salvează, iar ${code('jarvis nu')} renunță. ${code('jarvis undo')} retrage ultima salvare.\n\n` +
        `Oricine îmi scrie poate citi ce e salvat, așa că nu scrie parole și numere private de telefon. Ceilalți admini pot vedea cine ce a schimbat.\n\nMai multe exemple: ${PAGES.saving}`,
    ];
  },
  scope: { admin: true },
  requires: ['kb'],
  run: (ctx) => {
    const { say } = ctx;
    const { editor, cal, labelOf } = ctx.kb;
    // A change that was shown to be corrected comes back inside its block, which starts with the command, or with the
    // block around it. What is copied from the history has the invisible characters that `esc` put there.
    const rest = ctx.rest.replaceAll('\u200b', '');
    const text = (/```([\s\S]+?)```/.exec(rest)?.[1] ?? rest).replace(/^\s*jarvis\s+save\b/i, '').trim();
    const nothing = say('Nothing was saved.', 'Nu am salvat nimic.');
    if (!text) {
      return `${say(
        `Write after ${code('jarvis save')} what is new or what has changed. ${code('jarvis help save')} shows examples.`,
        `Scrie după ${code('jarvis save')} ce e nou sau ce s-a schimbat. ${code('jarvis ajutor save')} îți dă exemple.`,
      )} ${nothing}`;
    }
    const isPlain = !isStatement(text);
    if (isPlain && ctx.kb.draft) return fromPlainWords(ctx, text);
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
    return `${notRead}\n${problemsText(plan.problems, cal(), text)}`.trim();
  },
};
