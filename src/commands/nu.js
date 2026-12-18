import { code } from '../core/format.js';

/**
 * Drop the announcement Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'nu',
  summary: 'Admin: renunță la anunțul arătat.',
  usage: 'jarvis nu',
  man: `Renunță la ce ți-a arătat Jarvis după ${code('jarvis anunt')}. Nu se salvează nimic.`,
  scope: { admin: true },
  requires: ['kb'],
  run: (ctx) => (ctx.kb.editor.drop() ? 'Am renunțat. Nu am salvat nimic.' : 'Nu ai niciun anunț de confirmat aici.'),
};
