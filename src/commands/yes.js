import { code } from '../core/format.js';
import { problemsText, savedText } from '../kb/present.js';

/**
 * Save the change Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'yes',
  summary: 'Admin: save the change just shown.',
  usage: 'jarvis yes',
  man: `Saves what Jarvis has shown you after ${code('jarvis save')}, within 15 minutes and only in the chat you wrote in. ${code('jarvis da')} does the same.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length,
  run: (ctx) => {
    const { steps, problems } = ctx.kb.editor.confirm();
    if (problems) return problemsText(problems, ctx.kb.cal());
    return `${savedText(steps, ctx.kb.cal(), ctx.kb.labelOf)}\n${code('jarvis undo')} takes it back.`;
  },
};
