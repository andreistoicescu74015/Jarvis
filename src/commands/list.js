import { b, code, i, page } from '../core/format.js';
import { toKey } from '../kb/fold.js';
import { entriesText, historyText } from '../kb/present.js';

const PAGE = 20; // entries in one listing

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'list',
  summary: 'Admin: show what is saved, with its numbers.',
  usage: 'jarvis list [<subject>|#<number>]',
  man:
    `${code('jarvis list')} shows the newest entries with their numbers, and ${code('jarvis list atlas')} those of one subject.\n` +
    `${code('jarvis list #12')} shows every version of one entry.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => args.length <= 1,
  run: (ctx) => {
    const { kb, cal } = ctx.kb;
    const typed = ctx.args[0] ?? '';
    const number = /^#(\d+)$/.exec(typed);
    if (number) {
      const versions = kb.history(Number(number[1]));
      if (!versions.length) return `There is no ${code(typed)}.`;
      return [`${b(`History of ${typed}`)} ${code(versions[0].key)}`, historyText(versions, cal())].join('\n');
    }
    const key = toKey(typed);
    const all = kb.heads().filter((e) => !key || e.key === key || e.key.startsWith(`${key}/`));
    if (!all.length) return key ? `Nothing is saved about ${code(key)}.` : 'Nothing is saved yet.';
    const { shown, hidden } = page(all.reverse(), { limit: PAGE });
    const out = [b(`Saved (${all.length})`), entriesText(shown, cal())];
    if (hidden) out.push(i(`The newest ${shown.length}. Narrow it down with ${code('jarvis list atlas')}.`));
    return out.join('\n');
  },
};
