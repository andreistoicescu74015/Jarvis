import { code } from '../core/format.js';

/**
 * Drop the announcement Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'no',
  summary: 'Admin: drop the announcement just shown.',
  usage: 'jarvis no',
  man: `Drops what Jarvis has shown you after ${code('jarvis announce')}. Nothing is saved. ${code('jarvis nu')} does the same.`,
  scope: { admin: true },
  requires: ['kb'],
  run: (ctx) => (ctx.kb.editor.drop() ? 'Dropped. Nothing was saved.' : 'You have no announcement to confirm here.'),
};
