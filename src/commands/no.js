import { code } from '../core/format.js';

/**
 * Drop the change Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'no',
  summary: 'Drop the change just shown.',
  usage: 'jarvis no',
  details: `Drops what Jarvis has shown you after ${code('jarvis save')}. Nothing is saved. ${code('jarvis nu')} does the same.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length,
  run: (ctx) => (ctx.kb.editor.drop() ? 'Dropped. Nothing was saved.' : 'You have nothing to confirm here.'),
};
