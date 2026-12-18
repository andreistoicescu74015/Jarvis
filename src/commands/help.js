import { b, code, bullet, esc } from '../core/format.js';
import { checkScope } from '../core/scope.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'help',
  summary: 'List available commands.',
  usage: 'jarvis help | help admin',
  man:
    'Lists the commands you can run, grouped by who each one is for.\n' +
    `${code('jarvis help admin')} narrows it to the admin commands - only if you are an admin.\n` +
    `${code('jarvis man <command>')} explains a single command in detail.`,
  params: [{ name: 'role', enum: ['admin'], desc: 'show only the admin commands, or omit for everything you can run' }],
  run: (ctx) => {
    const role = (ctx.args[0] ?? '').toLowerCase();
    // Show only the commands the caller could actually run (by scope), so the list never advertises
    // what is unusable.
    const cmds = ctx.commands.filter((c) => checkScope(c.scope, ctx).ok);
    const line = (c) => `${b(c.name)}: ${esc(c.summary)}`;
    const byName = (a, b2) => a.name.localeCompare(b2.name);
    if (role === 'admin') {
      const items = cmds.filter((c) => c.scope?.admin).sort(byName).map(line);
      if (!items.length) return 'No admin commands available to you.';
      return [b('Admin commands'), bullet(items), `Try ${code('jarvis man <command>')} for details.`].join('\n');
    }
    // The full list is grouped by who a command is for, not alphabetical: someone reading `help` for
    // the first time should meet what anyone can use before the admin switches.
    const out = [`I'm Jarvis. Start your message with ${code('jarvis')} or ${code('@jarvis')}, in a group or in private.`];
    if (ctx.kb?.kb.heads().length) out.push(`Ask me about the announcements, in English or in Romanian: ${code('jarvis when is the atlas meeting?')}`);
    const open = cmds.filter((c) => !c.scope);
    const admin = cmds.filter((c) => c.scope?.admin);
    const owner = cmds.filter((c) => c.scope?.owner);
    if (open.length) out.push(b('Commands'), bullet(open.map(line)));
    if (admin.length) out.push(b('For admins'), bullet(admin.map(line)));
    if (owner.length) out.push(b('For the owner'), bullet(owner.map(line)));
    // Bootstrap: with no owner, say how one is made (the command is otherwise listed only for admins).
    if (!ctx.admins.hasOwner()) {
      out.push(`Jarvis has no owner yet: send ${code('jarvis admin claim')} in a private chat to become the owner.`);
    }
    out.push(`Try ${code('jarvis man <command>')} for details.`);
    return out.join('\n');
  },
};
