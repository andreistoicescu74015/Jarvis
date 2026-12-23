import { code } from '../core/format.js';
import { savedText } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';
import { isConsent } from '../kb/words.js';

const TOLD = ['add', 'update', 'move', 'fix', 'cancel']; // what a group may have to know

/**
 * Save the change Jarvis has just shown to this person, in this chat.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'yes',
  summary: ['Save the change I have just shown you.', 'Salvează schimbarea pe care tocmai ți-am arătat-o.'],
  details: [
    `It works for 15 minutes, in the chat where you sent the change, and only for you. ${code('jarvis da')} does the same.`,
    `Merge 15 minute, în chatul în care ai trimis schimbarea și doar pentru tine. ${code('jarvis yes')} face același lucru.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  // While a change waits, everything after "yes" is an answer to it, and not a question.
  takes: (args, { waits }) => !args.length || (waits && !args.at(-1).endsWith('?')),
  run: ({ args, rest, level, say, kb: { editor, cal, labelOf } }) => {
    if (args.length && !isConsent(rest)) {
      return say(
        `Nothing is saved yet, because I do not understand what you wrote after yes. Send only ${code('jarvis yes')} to save what I showed you, or the whole message again after ${code('jarvis save')} if something is wrong.`,
        `Încă nu am salvat nimic, pentru că nu înțeleg ce ai scris după da. Trimite doar ${code('jarvis da')} ca să salvez ce ți-am arătat, sau tot mesajul din nou după ${code('jarvis save')} dacă ceva e greșit.`,
      );
    }
    const { steps, problems } = editor.confirm();
    if (problems) return problemsText(problems, cal());
    const out = [savedText(steps, cal(), labelOf)];
    // Whoever saves in a private chat expects that the group hears about it. Asked there, the name finds the entry.
    const entry = level === 'private' && steps.find((s) => TOLD.includes(s.verb));
    if (entry) {
      const ask = code(`jarvis ${labelOf(entry.key).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()}`);
      out.push(say(`I write to nobody about it. If a group has to know, ask me there: ${ask}.`, `Nu scriu nimănui despre asta. Dacă un grup trebuie să știe, întreabă-mă acolo: ${ask}.`));
    }
    out.push(say(`${code('jarvis undo')} takes it back.`, `${code('jarvis undo')} retrage salvarea.`));
    return out.join('\n');
  },
};
