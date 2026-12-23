import { b, bullet, code, esc, page } from '../core/format.js';
import { ahead, current } from './answer.js';

const NAMED = 20; // names in one list

/** The names people can ask about: of the subjects that have something that is not over, the one with the newest entry first. */
export function namesIn({ kb, cal, labelOf }) {
  const entries = ahead(current(kb, cal().today), cal()).reverse();
  return [...new Set(entries.map((e) => e.key.split('/')[0]))].map(labelOf);
}

/**
 * What Jarvis is and how to ask, for somebody who meets it for the first time. The examples are about what is saved, so
 * that whoever copies one gets an answer.
 *
 * @param {{ kb?: import('../core/dispatch.js').Ctx['kb'], level: 'private'|'group', say: (en: string, ro: string) => string }} ctx
 */
export function introText({ kb, level, say }) {
  const { shown, hidden } = page(kb ? namesIn(kb) : [], { limit: NAMED });
  const name = esc(shown[0]);
  const out = [say(
    'I am Jarvis, a bot. I answer from what my admins have saved: dates, places, deadlines, rules and links.',
    'Sunt Jarvis, un bot. Răspund din ce au salvat adminii mei: date, locuri, termene, reguli și linkuri.',
  )];
  if (shown.length) {
    const isAlone = level === 'private';
    const examples = say(
      [`jarvis what do you know about ${name}?`, 'jarvis what is on tomorrow?', 'jarvis what deadlines are there?', 'jarvis what is new?'],
      [`jarvis ce știi despre ${name}?`, 'jarvis ce avem mâine?', 'jarvis ce termene sunt?', 'jarvis ce e nou?'],
    );
    out.push(
      `${say(`Start every message with my name, ${isAlone ? 'here too' : 'here or in a private chat'}, because I do not read the others:`, `Începe fiecare mesaj cu numele meu, ${isAlone ? 'și aici, în privat' : 'aici sau în privat'}, pentru că pe celelalte nu le citesc:`)}\n${bullet(examples.map(code))}`,
      `${b(say('I know about:', 'Știu despre:'))} ${shown.map(esc).join(', ')}${hidden ? say(` and ${hidden} more`, ` și încă ${hidden}`) : ''}`,
    );
  } else out.push(say('Nothing is saved yet.', 'Încă nu e nimic salvat.'));
  out.push(
    `${say(
      'I send no reminders, and I do not write when something changes. If something is wrong, tell one of my admins.',
      'Nu trimit mementouri și nu scriu când se schimbă ceva. Dacă ceva e greșit, spune-i unuia dintre adminii mei.',
    )}\n${say(`În română: ${code('jarvis ajutor')}`, `In English: ${code('jarvis help')}`)}`,
  );
  return out.join('\n\n');
}
