import { code, mono } from '../core/format.js';
import { copyable } from '../kb/present.js';

/**
 * Drop the change Jarvis has just shown to this person, in this chat, and help with writing it again.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'no',
  summary: ['Drop the change I have just shown you.', 'Renunță la schimbarea pe care tocmai ți-am arătat-o.'],
  details: [
    `Nothing is saved, and I show how to correct the change. ${code('jarvis nu')} does the same.`,
    `Nu se salvează nimic și îți arăt cum corectezi schimbarea. ${code('jarvis no')} face același lucru.`,
  ],
  scope: { admin: true },
  requires: ['kb'],
  // "No, the workshop": while a change waits, it is an answer to it.
  takes: (args, { waits }) => !args.length || (waits && !args.at(-1).endsWith('?')),
  run: ({ say, kb: { editor } }) => {
    const dropped = editor.drop();
    if (!dropped) return say('You have nothing to confirm here.', 'Nu ai nimic de confirmat aici.');
    const out = say('Dropped. Nothing was saved.', 'Am renunțat. Nu am salvat nimic.');
    if (!dropped.isDrafted) return out;
    return `${out} ${say(
      `To correct it, write the whole message again after ${code('jarvis save')}. Or change what is wrong in these lines and send them:`,
      `Ca să corectezi, scrie din nou tot mesajul după ${code('jarvis save')}. Sau schimbă ce e greșit în rândurile acestea și trimite-le:`,
    )}\n${mono(copyable(`jarvis save\n${dropped.source}`))}`;
  },
};
