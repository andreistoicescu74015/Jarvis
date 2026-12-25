import { code } from '../core/format.js';
import { toCorrect } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';

/**
 * Drop the change Jarvis has just shown to this person, in this chat, and help with writing it again.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'no',
  summary: ['Drop the change I have just shown you.', 'Renunță la schimbarea pe care tocmai ți-am arătat-o.'],
  details: [
    `Nothing is saved. After a change in plain words you can say what is wrong in the same message, such as ${code('jarvis no, at 10:00')}, and I show it again, corrected. ${code('jarvis nu')} does the same.`,
    `Nu se salvează nimic. După o schimbare în cuvinte obișnuite poți spune în același mesaj ce e greșit, de exemplu ${code('jarvis nu, la 10:00')}, și ți-o arăt din nou, corectată. ${code('jarvis nu')} și ${code('jarvis no')} fac același lucru.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  // "No, the workshop": while a change waits, it is an answer to it.
  takes: (args, { waits }) => !args.length || (waits && !args.at(-1).endsWith('?')),
  run: ({ args, lang, say, kb: { editor, cal } }) => {
    const dropped = editor.drop();
    // Whoever says what is wrong takes the change as waiting, so they are told how long one waits.
    if (!dropped) return args.length ? problemsText([{ code: 'nothing-pending' }], cal()) : say('You have nothing to confirm here.', 'Nu ai nimic de confirmat aici.');
    const out = say('Dropped. Nothing was saved.', 'Am renunțat. Nu am salvat nimic.');
    if (dropped.isDrafted) return `${out} ${toCorrect(dropped.source, lang)}`;
    // What is wrong cannot be read from lines of the fixed form: their author has them.
    return args.length ? `${out} ${say('To correct it, copy your message, change what is wrong and send it again.', 'Ca să corectezi, copiază mesajul tău, schimbă ce e greșit și trimite-l din nou.')}` : out;
  },
};
