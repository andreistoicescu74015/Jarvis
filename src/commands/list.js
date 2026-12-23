import { b, code, i, page } from '../core/format.js';
import { canonicalKey } from '../kb/edit.js';
import { toKey } from '../kb/fold.js';
import { friendlyId } from '../core/people.js';
import { entriesText, historyText } from '../kb/present.js';

const PAGE = 20; // entries in one listing. That of a subject is whole, because the line under a cut one could only name the same subject again.

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'list',
  summary: 'Show what is saved, with its numbers.',
  usage: 'jarvis list [<subject>|#<number>]',
  details:
    `${code('jarvis list')} shows the newest entries with their numbers, and ${code('jarvis list atlas')} those of one subject.\n` +
    `${code('jarvis list #12')} shows every version of one entry, and who saved it only in a private chat.`,
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => args.length <= 1,
  run: (ctx) => {
    const { kb, cal } = ctx.kb;
    const typed = ctx.args[0] ?? '';
    const number = /^#?(\d+)$/.exec(typed);
    if (number) {
      const versions = kb.history(Number(number[1]));
      if (!versions.length) return `There is no ${code(`#${number[1]}`)}.`;
      return [`${b(`History of #${number[1]}`)} ${code(versions[0].key)}`, historyText(versions, cal(), ctx.level === 'private' ? (id) => friendlyId(ctx.resolveUser(id)) : undefined)].join('\n');
    }
    const key = canonicalKey(toKey(typed), kb);
    const all = kb.heads().filter((e) => !key || e.key === key || e.key.startsWith(`${key}/`));
    if (!all.length) return key ? `There is nothing under ${code(key)}. To ask about it, leave out list: ${code(`jarvis ${key}`)}.` : 'Nothing is saved yet.';
    const { shown, hidden } = page(all.reverse(), { limit: key ? all.length : PAGE });
    const out = [b(`Saved (${all.length})`), entriesText(shown, cal())];
    if (hidden) {
      const subjects = [...new Set(all.map((e) => e.key.split('/')[0]))].sort();
      out.push(i(`The newest ${shown.length}. For the others, ask for a subject with ${code('jarvis list <subject>')}: ${subjects.join(', ')}.`));
    }
    return out.join('\n');
  },
};
