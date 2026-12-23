import { b, code, bullet, esc, page } from '../core/format.js';
import { checkScope } from '../core/scope.js';
import { ahead, current } from '../kb/answer.js';

/** One command in full: what it does, how to type it, who may use it, and the details. */
function commandText(cmd) {
  const who = cmd.scope?.owner ? 'the owner only' : cmd.scope?.admin ? 'admins only' : 'anyone';
  // The details are written by us, with their own formatting, so they are not escaped.
  return [`${b(cmd.name)}: ${esc(cmd.summary)}`, `${b('Usage')}: ${code(cmd.usage)}`, `${b('Who')}: ${who}`, '', cmd.details].join('\n');
}

/** What can be asked about, the subject with the newest entry first, in one line for both languages. */
function subjectsText({ kb, cal, labelOf }) {
  const entries = ahead(current(kb, cal().today), cal()).reverse();
  const { shown, hidden } = page([...new Set(entries.map((e) => e.key.split('/')[0]))], { limit: 20 });
  return shown.length ? `Subiecte / Subjects: ${shown.map((key) => esc(labelOf(key))).join(', ')}${hidden ? `, și încă ${hidden} / and ${hidden} more` : ''}` : '';
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'help',
  summary: 'Show what you can ask and send, or explain one command.',
  usage: 'jarvis help | help <command>',
  details: `${code('jarvis help')} lists what you can send, and names the subjects that have something that is not over. ${code('jarvis help save')} explains one command.`,
  takes: (args, commands) => !args.length || (args.length === 1 && commands.some((c) => c.name === args[0].toLowerCase())),
  run: (ctx) => {
    const named = ctx.commands.find((c) => c.name === (ctx.args[0] ?? '').toLowerCase());
    if (named) return commandText(named);

    // Only what the reader can run, so the list never advertises what is refused.
    const mine = ctx.commands.filter((c) => checkScope(c.scope, ctx).ok);
    const list = (title, commands) => (commands.length ? [b(title), bullet(commands.map((c) => `${b(c.name)}: ${esc(c.summary)}`))] : []);
    const out = [
      `Întreabă-mă ce vrei să știi, de exemplu ${code('jarvis când e ședința atlas?')}`,
      `Ask me what you need to know, such as ${code('jarvis when is the atlas meeting?')}`,
      ...list('Commands', mine.filter((c) => !c.scope)),
      ...list('For admins', mine.filter((c) => c.scope?.admin)),
      ...list('For the owner', mine.filter((c) => c.scope?.owner)),
    ];
    if (ctx.isAdmin) out.push(`${code('jarvis help save')} explains one command.`);
    // With no owner, the one who set the bot up is told how to become it, but not a whole group.
    if (!ctx.admins.hasOwner() && ctx.level === 'private') out.push(`Jarvis has no owner yet: send ${code('jarvis admin claim')} here to become the owner.`);
    const subjects = ctx.kb && subjectsText(ctx.kb);
    if (subjects) out.push(subjects);
    return out.join('\n');
  },
};
