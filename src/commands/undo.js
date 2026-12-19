import { b, esc } from '../core/format.js';
import { problemsText } from '../kb/present.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'undo',
  summary: 'Admin: take back the last save.',
  usage: 'jarvis undo',
  man: 'Takes back the last saved message, whoever sent it. Sent again, it takes back the one before.',
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length,
  run: (ctx) => {
    const { undone, problems } = ctx.kb.editor.undo();
    return problems ? problemsText(problems, ctx.kb.cal()) : `${b('Took back the last save:')}\n${esc(undone.source)}`;
  },
};
