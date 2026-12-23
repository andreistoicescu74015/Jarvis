/**
 * A command the bot can run.
 *
 * @typedef {Object} Command
 * @property {string} name                       Unique, lowercase (e.g. 'ping').
 * @property {import('../kb/words.js').Said} summary  One line, shown by `help`.
 * @property {import('../kb/words.js').Said | ((ctx: import('./dispatch.js').Ctx) => import('../kb/words.js').Said)} details  The long form, shown by `help <command>`.
 * @property {string[]} [requires]               What the command needs: `kb`, or a control of the bot such as `lifecycle.restart`. Where it is missing, the dispatcher says that the command is not available.
 * @property {(args: string[], now: { commands: Command[], waits: boolean, isName: (text: string) => boolean }) => boolean} [takes]  Whether these words can be its arguments. If not, the message is a sentence that starts with the same word ("no idea when the meeting is"), and not this command. `waits`: a change waits for the answer of this person. `isName`: these words are the name of a subject, and this person is an admin.
 * @property {RegExp} [meant]                    Other words for it, as a whole message: folded, and without the marks at the end. Nothing is run by them: an admin is told the name.
 * @property {import('./scope.js').Scope} [scope] Optional permission requirements.
 * @property {(ctx: import('./dispatch.js').Ctx) => unknown} run
 *
 * @typedef {Object} Registry
 * @property {(name: string) => (Command | undefined)} get
 * @property {() => Command[]} all
 */

/** The commands that everybody needs have a Romanian name too. */
const ROMANIAN = { yes: 'da', no: 'nu', help: 'ajutor' };

/** What a command is called in a language. @param {string} name @param {import('../kb/words.js').Lang} lang */
export const nameIn = (name, lang) => (lang === 'ro' && ROMANIAN[name]) || name;

/** The command that a word names, in either language. @param {string} word */
export const nameFrom = (word) => Object.keys(ROMANIAN).find((name) => ROMANIAN[name] === word) ?? word;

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
    all: () => [...map.values()],
  };
}
