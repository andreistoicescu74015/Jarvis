import { readFileSync } from 'node:fs';
import { b, bullet } from '../core/format.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

/**
 * What Jarvis holds and what is switched on. Read-only.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'status',
  summary: 'Show what is saved, what is switched on, and the version.',
  usage: 'jarvis status',
  details: 'Counts the entries and the people, and shows whether plain words are on, how the weeks are numbered, and which version runs.',
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length,
  run: (ctx) => {
    const { weeks } = ctx.kb.cal();
    const others = ctx.admins.list().filter((a) => !a.owner).length;
    const commit = process.env.JARVIS_COMMIT?.slice(0, 7);
    return [
      b('Status'),
      bullet([
        `Entries: ${b(String(ctx.kb.kb.heads().length))}`,
        `Admins, besides the owner: ${b(String(others))}`,
        `Plain words after ${b('save')}: ${b(ctx.kb.draft ? 'on' : 'off')}`,
        `Numbered weeks: ${b(weeks.length ? `1-${weeks.at(-1).n}` : 'none')}`,
        `Version: ${b(version)}${commit ? ` (${commit})` : ''}`,
      ]),
    ].join('\n');
  },
};
