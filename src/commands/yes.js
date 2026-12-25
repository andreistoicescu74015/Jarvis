import { code } from '../core/format.js';
import { inQuestion } from '../kb/label.js';
import { savedText } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';
import { isConsent } from '../kb/words.js';

const TOLD = ['add', 'update', 'move', 'fix', 'cancel']; // what a group may have to know
/** Its answer looks as before, without the words that it is not confirmed. */
const isSettled = ({ before, after }) => before?.certainty === 'tentative' && after.certainty === 'confirmed';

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
    `Merge 15 minute, în chatul în care ai trimis schimbarea și doar pentru tine. ${code('jarvis da')} și ${code('jarvis yes')} fac același lucru.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  // While a change waits, everything after "yes" is an answer to it, and not a question.
  takes: (args, { waits }) => !args.length || (waits && !args.at(-1).endsWith('?')),
  run: ({ args, rest, level, say, kb: { editor, cal, labelOf } }) => {
    if (args.length && !isConsent(rest)) {
      return say(
        `Nothing is saved yet, because I do not understand what you wrote after yes. Send only ${code('jarvis yes')} to save what I showed you. If something is wrong, copy your message, change it and send it again.`,
        `Încă nu am salvat nimic, pentru că nu înțeleg ce ai scris după da. Trimite doar ${code('jarvis da')} ca să salvez ce ți-am arătat. Dacă ceva e greșit, copiază mesajul tău, schimbă-l și trimite-l din nou.`,
      );
    }
    const { steps, problems } = editor.confirm();
    if (problems) return problemsText(problems, cal());
    const out = [savedText(steps, cal(), labelOf)];
    // Whoever saves in a private chat expects that the group hears about it. Asked there, the name finds the entry.
    const told = level === 'private' ? steps.filter((s) => TOLD.includes(s.verb)) : [];
    if (told.length) {
      // One question that shows all of it.
      const ask = told.length > 1 || told.some(isSettled) ? say(code('jarvis what is new?'), code('jarvis ce e nou?')) : code(`jarvis ${inQuestion(labelOf(told[0].key)).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()}`);
      out.push(say(`I write to nobody about it. If a group has to know, ask me there: ${ask}.`, `Nu scriu nimănui despre asta. Dacă un grup trebuie să știe, întreabă-mă acolo: ${ask}.`));
    }
    out.push(say(`${code('jarvis undo')} takes back the last save, whoever made it.`, `${code('jarvis undo')} retrage ultima salvare, indiferent cine a făcut-o.`));
    return out.join('\n');
  },
};
