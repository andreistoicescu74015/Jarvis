import { code } from '../core/format.js';
import { problemsText } from '../kb/present.js';

/**
 * Save the announcement Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'da',
  summary: 'Admin: salvează anunțul arătat.',
  usage: 'jarvis da',
  man: `Salvează ce ți-a arătat Jarvis după ${code('jarvis anunt')}, în cel mult 15 minute și doar în chatul în care ai scris.`,
  scope: { admin: true },
  requires: ['kb'],
  confirm: true, // a confirmation only counts when a person types it
  run: (ctx) => {
    const { steps, problems } = ctx.kb.editor.confirm();
    if (problems) return problemsText(problems, ctx.kb.cal());
    return `Am salvat${steps.length > 1 ? ` (${steps.length} schimbări)` : ''}. ${code('jarvis anunt undo')} anulează.`;
  },
};
