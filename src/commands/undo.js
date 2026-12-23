import { b, code, mono } from '../core/format.js';
import { friendlyId } from '../core/people.js';
import { dayOf } from '../kb/calendar.js';
import { copyable, dayText, restoredText } from '../kb/present.js';
import { problemsText } from '../kb/problems.js';
import { labellerOf, savesOf } from '../kb/report.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'undo',
  summary: ['Take back the last save.', 'Retrage ultima salvare.'],
  details: [
    'Takes back at once all that the last "yes" saved, whoever sent it. Sent again, it takes back the save before that one. I show what I took back, so that you can save it again.',
    'Retrage imediat tot ce a salvat ultimul "da", indiferent cine l-a trimis. Trimisă din nou, comanda retrage salvarea dinainte. Îți arăt ce am retras, ca să poți salva din nou.',
  ],
  scope: { admin: true },
  requires: ['kb'],
  takes: (args) => !args.length,
  meant: /^(?:(?:retrage|revoca|anuleaza|sterge|desfa|undo|revert|cancel|delete|take back) (?:ultim\w+|the last|my last|last) (?:salvar\w*|schimbar\w*|modificar\w*|saves?|change|one)|take (?:it|that|this) back|(?:retrage|desfa)(?:-?[ol])?|revert(?: it)?)$/,
  run: ({ say, sender, level, resolveUser, kb: { kb, editor, cal } }) => {
    if (editor.waiting()?.steps) {
      return say(
        `Your last change is not saved yet, so I took nothing back. ${code('jarvis no')} drops it. After that, ${code('jarvis undo')} takes back the save before it.`,
        `Ultima ta schimbare nu e salvată încă, așa că nu am retras nimic. ${code('jarvis nu')} renunță la ea. După aceea, ${code('jarvis undo')} retrage salvarea dinainte.`,
      );
    }
    const { undone, problems } = editor.undo();
    if (problems) return problemsText(problems, cal());
    // The newest batch is the undo itself. It has no steps when the save had changed nothing.
    const saves = savesOf(kb.batchesSince(Date.now() - 60_000).filter((s) => s.undoes === undone.id), kb);
    const now = saves.flatMap((s) => s.steps);
    const what = now.length ? restoredText(now, cal(), labellerOf(saves, kb)) : say('It had changed nothing.', 'Nu schimbase nimic.');
    const again = undone.source.startsWith('weeks ') ? `jarvis ${undone.source}` : `jarvis save\n${undone.source}`;
    // It may not be the save that this admin has in mind.
    const day = dayOf(undone.at) === cal().today ? '' : dayText(dayOf(undone.at), cal());
    const by = resolveUser(undone.by); // WhatsApp has two ids for one person
    const other = by === resolveUser(sender) ? '' : level === 'private' ? friendlyId(by) : say('another admin', 'alt admin');
    const title = say(
      `Took back the last save${day && `, of ${day}`}${other && `, made by ${other}`}:`,
      `Am retras ultima salvare${day && `, din ${day}`}${other && `, făcută de ${other}`}:`,
    );
    return `${b(title)}\n${what}\n\n${say('To save it again, send:', 'Ca să salvezi din nou, trimite:')}\n${mono(copyable(again))}`;
  },
};
