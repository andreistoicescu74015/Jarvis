import { b, code } from '../core/format.js';
import { PAGES } from '../core/pages.js';

/**
 * Owner: delete all the information and restart clean. The WhatsApp login and the admins are kept, so
 * it is NOT a logout. `undo` cannot take it back, so `reset` alone only says what `reset all` does.
 *
 * @type {import('../core/registry.js').Command}
 */
export default {
  name: 'reset',
  summary: ['Delete everything that is saved.', 'Șterge tot ce e salvat.'],
  details: [
    `${code('jarvis reset all')} deletes everything that is saved, then restarts me. ${code('jarvis undo')} cannot take it back.\n` +
      `What was saved before the last daily copy stays on the server for 14 days, and longer in its backups. How to bring it back: ${PAGES.dailyCopies}\n` +
      'My link to WhatsApp, the owner, the admins, and the ids and phone numbers of the people who wrote to me stay: this is no logout.',
    `${code('jarvis reset all')} șterge tot ce e salvat, apoi mă repornește. ${code('jarvis undo')} nu poate retrage asta.\n` +
      `Ce era salvat înainte de ultima copie zilnică rămâne pe server 14 zile, iar în copiile de siguranță ale serverului mai mult. Cum aduci totul înapoi: ${PAGES.dailyCopies}\n` +
      'Conectarea mea la WhatsApp, proprietarul, adminii și id-urile și numerele de telefon ale celor care mi-au scris rămân: nu e o deconectare.',
  ],
  scope: { owner: true },
  meant: /^(?:(?:sterge|delete|erase|remove|wipe|clear) (?:tot(?:ul)?|toate(?: datele)?|everything|all(?: (?:the )?data)?|the database)|factory reset|reseteaza(?: tot)?)$/,
  requires: ['lifecycle.wipe'],
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'all'),
  run: ({ args, lifecycle, say }) => {
    if (!args.length) {
      return say(
        `This deletes everything that is saved, and ${code('jarvis undo')} cannot take it back. Send ${code('jarvis reset all')} if you mean it. After that, only somebody with access to the server can bring back what the last daily copy has: ${PAGES.dailyCopies}`,
        `Asta șterge tot ce e salvat, iar ${code('jarvis undo')} nu poate retrage asta. Trimite ${code('jarvis reset all')} dacă asta vrei. După aceea, doar cineva cu acces la server poate aduce înapoi ce are ultima copie zilnică: ${PAGES.dailyCopies}`,
      );
    }
    lifecycle.wipe();
    return say(
      `${b('Deleting everything that is saved, and restarting.')} My link to WhatsApp, the owner, the admins, the ids and phone numbers of people, and the daily copies of the last 14 days stay. How to go back to one: ${PAGES.dailyCopies}`,
      `${b('Șterg tot ce e salvat și repornesc.')} Rămân conectarea mea la WhatsApp, proprietarul, adminii, id-urile și numerele de telefon ale oamenilor și copiile zilnice din ultimele 14 zile. Cum revii la una dintre ele: ${PAGES.dailyCopies}`,
    );
  },
};
