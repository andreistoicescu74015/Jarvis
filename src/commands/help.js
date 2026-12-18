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
    const cmds = ctx.commands.filter((c) => checkScope(c.scope, { isAdmin: ctx.isAdmin }).ok);
    const line = (c) => `${b(c.name)}: ${esc(c.summary)}`;
    const byName = (a, b2) => a.name.localeCompare(b2.name);
    if (role === 'admin') {
      const items = cmds.filter((c) => c.scope?.admin).sort(byName).map(line);
      if (!items.length) return 'No admin commands available to you.';
      return [b('Admin commands'), bullet(items), `Try ${code('jarvis man <command>')} for details.`].join('\n');
    }
    // The full list is grouped by who a command is for, not alphabetical: someone reading `help` for
    // the first time should meet what anyone can use before the admin switches.
    const out = [`I'm Jarvis. Address me with ${code('jarvis <command>')} or by @mentioning me.`];
    if (ctx.kb?.kb.heads().length) out.push(`Întreabă-mă despre anunțuri, de exemplu ${code('jarvis când e testul la mn?')}`);
    const open = cmds.filter((c) => !c.scope?.admin);
    const admin = cmds.filter((c) => c.scope?.admin);
    if (open.length) out.push(b('Commands'), bullet(open.map(line)));
    if (admin.length) out.push(b('For admins'), bullet(admin.map(line)));
    // Bootstrap: with no admin at all, say how the first one is made (the command is otherwise
    // listed only for admins).
    if (ctx.admins && !ctx.admins.exists()) {
      out.push(`Jarvis has no admin yet: send ${code('jarvis admin claim')} in a private chat to become the first.`);
    }
    out.push(`Try ${code('jarvis man <command>')} for details.`);
    return out.join('\n');
  },
};
