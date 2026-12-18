import { code } from '../core/format.js';
import { problemsText } from '../kb/present.js';

/**
 * Save the announcement Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'yes',
  summary: 'Admin: save the announcement just shown.',
  usage: 'jarvis yes',
  man: `Saves what Jarvis has shown you after ${code('jarvis announce')}, within 15 minutes and only in the chat you wrote in. ${code('jarvis da')} does the same.`,
  scope: { admin: true },
  requires: ['kb'],
  confirm: true, // a confirmation only counts when a person types it
  run: (ctx) => {
    const { steps, problems } = ctx.kb.editor.confirm();
    if (problems) return problemsText(problems, ctx.kb.cal());
    return `Saved${steps.length > 1 ? ` (${steps.length} changes)` : ''}. ${code('jarvis announce undo')} takes it back.`;
  },
};
