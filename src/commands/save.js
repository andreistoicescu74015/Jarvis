import { b, bullet, code, esc, mono } from '../core/format.js';
import { isLikeStatement, isStatement } from '../kb/draft.js';
import { previewText, problemsText } from '../kb/present.js';

/** Text for a monospace block, where only the backtick is markup. What else `esc` adds would end up in the copy. */
const copyable = (text) => esc(text).replace(/([*_~])\u200b/g, '$1');

const HOW = `${code('jarvis help save')} shows how`;

/** Plain words: the statements they became go the same way as typed ones, and are shown so that they can be corrected. */
async function fromPlainWords(ctx, text) {
  const { editor, cal, labelOf, draft } = ctx.kb;
  const dropped = editor.drop(); // `yes` after this message must not save an older change
  const { source, questions = [], unreachable } = await draft(text);
  if (unreachable) return `I cannot reach GitHub Copilot now, so I cannot read plain words. Try again later, or write it in the fixed form: ${HOW}. Nothing was saved.`;
  const asked = questions.length ? `${b('I am not sure about this:')}\n${bullet(questions.map(esc))}` : '';
  if (!source) {
    if (asked) return `${asked}\nSend it again with the answer. Nothing was saved.`;
    return `I could not turn that into a change. Try other words, or write it in the fixed form: ${HOW}. Nothing was saved.`;
  }
  const plan = editor.propose(source);
  const shown = plan.problems ? problemsText(plan.problems, cal()) : previewText({ ...plan, replaces: dropped }, cal(), labelOf);
  return [shown, asked, `To correct it, change these lines and send them after ${code('jarvis save')}:\n${mono(copyable(source))}`].filter(Boolean).join('\n\n');
}

/**
 * Edit the knowledge base. Nothing is written here: the statements are shown back, and `jarvis yes`
 * from the same person in the same chat saves them.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'save',
  summary: 'Add, change or retire information.',
  usage: 'jarvis save <what is new or changed, in plain words> | save <statements>',
  details:
    `Write in plain words, in English or in Romanian, if ${code('jarvis status')} says that they are on. Start with the name, then say what happens, when and where: ${code('jarvis save The Atlas meeting moves to Friday 15 January, 15:00-17:00.')} ` +
    `Start with ${code('New:')} when it is not saved yet. More examples: https://github.com/andreistoicescu74015/Jarvis/wiki/Recording-information\n` +
    'Or write statements on the lines under the command. ' +
    `Jarvis shows what it understood and saves it only after you answer ${code('jarvis yes')}.\n` +
    `${code('add atlas/meeting')} adds, ${code('update')} changes, ${code('move')} changes the time or the place, ${code('fix')} corrects a mistake, ` +
    `${code('cancel')} cancels, ${code('retire')} removes it from the answers.\n` +
    `Under it go the fields, one on each line: ${code('kind: deadline')} for a last day, ${code('when: 20.11 14:00-16:00')}, ${code('where: Room 2')}, ${code('for: 101, 102/1')}, ` +
    `${code('text: ...')}, ${code('note: ...')}, ${code('url: Calendar = https://...')}, ${code('certainty: tentative')}, ${code('until: 22.01')}, ${code('points: 10')}.\n` +
    `A time can also be ${code('3-5 feb')}, ${code('week 13-14')}, ${code('every fri 16:00-18:00')} or ${code('tbd')}. In a change, ${code('-')} removes a field, such as ${code('until: -')}. With ${code('was:')} the change is refused when the old value is not the one you think.\n` +
    `${code('alias atlas')} with ${code('to: new office')} gives the subject one more name.\n` +
    `${code('jarvis list atlas')} shows the entries with their numbers, and ${code('update #12')} changes that one. ${code('jarvis undo')} takes back the last save.\n` +
    'The other admins can see who changed what.',
  scope: { admin: true },
  requires: ['kb'],
  run: (ctx) => {
    const { editor, cal, labelOf } = ctx.kb;
    // A change that was shown to be corrected comes back inside its block, or with the block around it. What is copied
    // from the history has the invisible characters that `esc` put there.
    const rest = ctx.rest.replaceAll('\u200b', '');
    const text = /```([\s\S]+?)```/.exec(rest)?.[1].trim() ?? rest;
    if (!text) return `Write what is new or what changed after ${code('jarvis save')}. ${HOW}.`;
    const isPlain = !isStatement(text);
    if (isPlain && ctx.kb.draft) return fromPlainWords(ctx, text);
    // Without a model it can also be a statement with a slip in it. An ordinary sentence would only get a list of errors.
    const notRead = isPlain ? `Plain words are not switched on here. Write it in the fixed form: ${HOW}.` : '';
    if (isPlain && !isLikeStatement(text)) return notRead;
    const plan = editor.propose(text);
    if (!plan.problems) return previewText(plan, cal(), labelOf);
    return `${notRead}\n${problemsText(plan.problems, cal())}`.trim();
  },
};
