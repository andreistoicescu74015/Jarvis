/**
 * A command the bot can run.
 *
 * @typedef {Object} Command
 * @property {string} name                       Unique, lowercase (e.g. 'ping').
 * @property {string} summary                    One line, shown by `help`.
 * @property {string} usage                      How it is typed.
 * @property {string} details                    The long form, shown by `help <command>`.
 * @property {string[]} [requires]               ctx capabilities the command needs (e.g. ['store']); the dispatcher reports it unavailable when one is missing.
 * @property {(args: string[], commands: Command[]) => boolean} [takes]  Whether these words can be its arguments. If not, the message is a sentence that starts with the same word ("no idea when the meeting is"), and not this command.
 * @property {import('./scope.js').Scope} [scope] Optional permission requirements.
 * @property {(ctx: import('./dispatch.js').Ctx) => unknown} run
 *
 * @typedef {Object} Registry
 * @property {(name: string) => (Command | undefined)} get
 * @property {(name: string) => boolean} has
 * @property {() => Command[]} all
 */

/**
 * Build a command registry from a list of commands.
 *
 * @param {Command[]} [commands]
 * @returns {Registry}
 */
export function createRegistry(commands = []) {
  const map = new Map();
  for (const cmd of commands) {
    if (!cmd || typeof cmd.name !== 'string' || typeof cmd.run !== 'function') {
      throw new TypeError('registry: each command needs a string `name` and a `run` function');
    }
    if (map.has(cmd.name)) {
      throw new Error(`registry: duplicate command '${cmd.name}'`);
    }
    map.set(cmd.name, cmd);
  }
  return {
    get: (name) => map.get(name),
    has: (name) => map.has(name),
    all: () => [...map.values()],
  };
}
