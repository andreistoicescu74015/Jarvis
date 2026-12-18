import { b, i, code, bullet, page, esc } from '../core/format.js';

const PAGE = 30; // groups shown by one listing, so a bot in many chats still produces a readable message

/**
 * Resolve what the admin typed to exactly one group: its id, or its NAME. The id is what WhatsApp
 * uses and what nobody can retype from a phone (`120363041234567890@g.us`), so a name - or a
 * distinctive part of one - is accepted too, matched case-insensitively. An ambiguous name is
 * REFUSED rather than guessed: the same argument also drives `deactivate`, and hitting the wrong
 * group there tears it down.
 *
 * @returns {{ ok: true, group: object } | { ok: false, message: string }}
 */
function findGroup(arg, known) {
  const byId = known.find((g) => g.id === arg);
  if (byId) return { ok: true, group: byId };
  // Without the membership list nothing can be verified. Refuse instead of guessing.
  if (!known.length) {
    return {
      ok: false,
      message: `I can't fetch the group list right now, so I can't check which group that is - try again in a moment, or run the command inside the group itself.`,
    };
  }
  const q = arg.toLowerCase();
  const exact = known.filter((g) => String(g.name).toLowerCase() === q);
  const hits = exact.length ? exact : known.filter((g) => String(g.name).toLowerCase().includes(q));
  if (hits.length === 1) return { ok: true, group: hits[0] };
  if (!hits.length) return { ok: false, message: `I'm not in a group called ${code(esc(arg))} (see ${code('jarvis groups')}).` };
  return {
    ok: false,
    message: `${code(esc(arg))} fits ${hits.length} groups: ${hits.slice(0, 5).map((g) => b(esc(g.name))).join(', ')}. Use the full name.`,
  };
}

/**
 * Admin-only: list and authorize the groups Jarvis runs in. `jarvis groups`
 * lists every group the bot is a member of, each with its id and whether Jarvis is active
 * there. A group is inactive (the bot stays silent) until an admin activates it:
 * `jarvis groups activate` turns on the current group, `jarvis groups activate <name>` one
 * named by its name (or its id); `deactivate` reverses it. The platform supplies the
 * membership list via `ctx.listGroups`; off a group platform it is empty.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'groups',
  summary: 'Admin: list and activate/deactivate the groups the bot runs in.',
  usage: 'jarvis groups | groups activate [<name>] | groups deactivate [<name>]',
  man:
    'List the groups Jarvis is in, with their ids and whether the bot is active in each.\n' +
    'Jarvis stays silent in a group until you activate it.\n' +
    `${code('jarvis groups activate')} turns on the group you are in.\n` +
    `${code('jarvis groups activate <name>')} turns on another one - the name from the list (a ` +
    'distinctive part of it is enough); the id works too. An ambiguous name is refused, never guessed.\n' +
    `${code('jarvis groups deactivate [<name>]')} turns it back off and clears what that chat held.\n` +
    'Naming a group needs the group list to be reachable; activation survives restarts.',
  scope: { admin: true },
  // `deactivate` silences a group and wipes its schedules and data - destructive, so the AI
  // translator never auto-runs it from a guess (an admin must type it).
  confirm: (args) => (args[0] ?? '').toLowerCase() === 'deactivate',
  params: [
    { name: 'action', enum: ['activate', 'deactivate'], desc: 'turn the bot on/off in a group, or omit to list groups' },
    // Variadic, and last: a group NAME has spaces ("Anul 3 Info"), and a non-variadic argument is
    // refused by the tool bridge for containing one - so the model could name only single-word groups
    // while a typed command handled any of them.
    { name: 'id', desc: 'the group name or id (omit for the current group)', variadic: true },
  ],
  run: async (ctx) => {
    const sub = (ctx.args[0] ?? '').toLowerCase();
    if (sub === 'activate' || sub === 'deactivate') return manage(ctx, sub);
    return list(ctx);
  },
};

/** Turn activation on/off for the current chat (no argument) or one named by its name or id. */
async function manage(ctx, sub) {
  if (!ctx.activation) return 'Activation is unavailable here.';
  // Everything after the verb is the target, so a group NAME with spaces reads naturally.
  const arg = ctx.args.slice(1).join(' ').trim();
  const known = ctx.listGroups ? await ctx.listGroups() : [];
  let match;
  if (arg) {
    const found = findGroup(arg, known);
    if (!found.ok) return found.message;
    match = found.group;
  }
  const id = match ? match.id : ctx.level !== 'private' ? ctx.chatId : '';
  if (!id) {
    return `Run this in the group, or name it: ${code(`jarvis groups ${sub} <name>`)} (names from ${code('jarvis groups')}).`;
  }
  if (!match) match = known.find((g) => g.id === id); // the in-chat form: look the current chat up for its name
  const name = match ? b(esc(match.name)) : code(esc(id));

  if (sub === 'activate') {
    return (await ctx.activation.activate(id, ctx.sender))
      ? `Activated Jarvis in ${name}.`
      : `${name} is already active.`;
  }
  return ctx.activation.deactivate(id) ? `Deactivated Jarvis in ${name}.` : `${name} was not active.`;
}

/** List the groups, alphabetically, each tagged active or inactive. */
async function list(ctx) {
  const groups = ctx.listGroups ? await ctx.listGroups() : [];
  if (!groups.length) return 'No groups found (or not available here).';
  const active = new Set(ctx.activation ? ctx.activation.list() : []);
  const tag = (g) => {
    const size = Number.isFinite(g.size) ? ` ${i(`(${g.size})`)}` : '';
    const state = ctx.activation ? ` ${i(active.has(g.id) ? '(active)' : '(inactive)')}` : '';
    return `${b(esc(g.name))} ${code(esc(g.id))}${size}${state}`;
  };
  const sorted = groups.slice().sort((a, b2) => String(a.name).localeCompare(String(b2.name)));
  const { shown, hidden } = page(sorted, { limit: PAGE }); // a bot in many groups still gets a readable list
  const out = [`${b('Groups')} ${i(`(${groups.length})`)}`, bullet(shown.map(tag))];
  if (hidden) out.push(i(`Showing ${shown.length} of ${groups.length}, alphabetically.`));
  return out.join('\n');
}
