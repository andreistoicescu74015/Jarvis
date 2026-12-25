import { code, esc } from '../core/format.js';
import { fold } from './fold.js';
import { sayIn } from './words.js';

/** @typedef {(en: string, ro: string) => string} Say */

/** Said to whoever wants a change and is no admin. "Not allowed" alone sends people to the admins of the WhatsApp group. @param {Say} both */
export const onlyAdminsText = (both) => both(
  'Only my admins can change what I know, and I do not say who they are. Ask in the group, then tell one of them what is wrong or missing. The admins of the WhatsApp group may be other people.',
  'Doar adminii mei pot schimba ce știu, iar eu nu spun cine sunt ei. Întreabă în grup, apoi spune-i unuia dintre ei ce e greșit sau lipsește. Adminii grupului de WhatsApp pot fi alții.',
);

/** "Who changed the exam?", and not "who can change it?". */
const CHANGED = /\b(?:(?:a|au) (?:\w+ )?(?:schimb|modific|mut|salv|adaug|anul|scris|sters)\w*|changed|edited|moved|saved|added|cancell?ed|wrote|deleted)\b/;

/** What to write instead of a change without the word `save`. */
function changeText(question, say) {
  const [first, ...more] = question.split('\n');
  const changed = say('I changed nothing.', 'Nu am schimbat nimic.');
  // "Cancel" alone says nothing about what.
  if (!more.length && /^\p{L}+\W*$/u.test(first)) return `${changed} ${say(`Write after ${code('jarvis save')} what is new or what has changed. ${code('jarvis help save')} shows examples.`, `Scrie după ${code('jarvis save')} ce e nou sau ce s-a schimbat. ${code('jarvis ajutor save')} îți dă exemple.`)}`;
  return `${changed} ${say('To save a change, write', 'Ca să salvezi o schimbare, scrie')} ${code('save')} ${say('after my name:', 'după numele meu:')} ${code(`jarvis save ${esc(first)}`)}${more.length ? say(', with the other lines under it', ', cu celelalte rânduri sub el') : ''}.`;
}

/**
 * What is said to a request that no entry can answer (see requests.js). It comes before the answer, or the answer would
 * look like a yes.
 *
 * @param {ReturnType<import('./requests.js').requestIn>} request
 * @param {{ question: string, level: 'private'|'group', isAdmin: boolean, isOwner: boolean, say: Say, both: Say }} said
 *   `say`: in the language of the person. `both`: the same, or in both languages while theirs is not known.
 * @returns {string | undefined}
 */
export function remarkOn(request, { question, level, isAdmin, isOwner, say, both }) {
  const start = code('jarvis');
  switch (request) {
    case 'tell': return both(
      'I write to nobody by myself. If a group has to know something, ask me there, and everybody sees the answer.',
      'Nu scriu nimănui din proprie inițiativă. Dacă un grup trebuie să știe ceva, întreabă-mă acolo, și toți văd răspunsul.',
    );
    case 'language': return both(
      'I answer in English or in Romanian, the language you write in. What my admins saved stays as they wrote it.',
      'Răspund în română sau în engleză, după cum îmi scrii. Ce au salvat adminii mei rămâne cum au scris ei.',
    );
    case 'watch': return both(
      `I do not write when something changes: I only answer when somebody writes to me. ${code('jarvis what is new?')} shows the latest changes.`,
      `Nu scriu când se schimbă ceva: răspund doar când îmi scrie cineva. ${code('jarvis ce e nou?')} arată ultimele schimbări.`,
    );
    case 'reminder': return both(
      'I send no reminders: I only answer when somebody writes to me. Set one on your phone.',
      'Nu trimit mementouri: răspund doar când îmi scrie cineva. Pune-ți unul pe telefon.',
    );
    case 'privacy': return level === 'private'
      ? both(
        'Only you see this chat, and whoever has my phone. I read only the messages that start with my name, and I do not store questions.',
        'Chatul acesta îl vezi doar tu și cine are telefonul meu. Citesc doar mesajele care încep cu numele meu și nu păstrez întrebările.',
      )
      : both(
        `In a group, everybody sees what you ask. To ask alone, open my private chat from the list of members of the group, and start with ${start} there too: only you see that chat, and whoever has my phone. I read only the messages that start with my name, and I do not store questions.`,
        `În grup, toți văd ce mă întrebi. Ca să nu vadă alții, deschide chatul meu privat din lista de membri a grupului și începe și acolo cu ${start}: chatul acela îl vezi doar tu și cine are telefonul meu. Citesc doar mesajele care încep cu numele meu și nu păstrez întrebările.`,
      );
    // Each language whole, because the text is put together from parts.
    case 'change': return isAdmin ? both(changeText(question, sayIn('en')), changeText(question, sayIn('ro'))) : onlyAdminsText(both);
    case 'add':
    case 'how': return isAdmin ? say(`${code('jarvis help save')} shows how to save something or change it.`, `${code('jarvis ajutor save')} arată cum salvezi ceva sau cum schimbi ce e salvat.`) : onlyAdminsText(both);
    case 'role': return isOwner
      ? say(
        `To make somebody an admin, send ${code('jarvis admin add')} and their phone number, such as ${code('jarvis admin add +40 712 345 678')}. ${code('jarvis admin remove')} with the same number takes the role away.`,
        `Ca să faci pe cineva admin, trimite ${code('jarvis admin add')} și numărul de telefon al persoanei, de exemplu ${code('jarvis admin add +40 712 345 678')}. ${code('jarvis admin remove')} cu același număr îi ia rolul.`,
      )
      : isAdmin ? say(`Only my owner chooses the admins. ${code('jarvis admin')} in a private chat shows who the owner is.`, `Doar proprietarul meu alege adminii. ${code('jarvis admin')}, trimis în privat, arată cine e.`) : onlyAdminsText(both);
    case 'who':
      if (isAdmin && CHANGED.test(fold(question))) return say(
        `${code('jarvis list')} with a name, such as ${code('jarvis list atlas')}, shows the numbers. ${code('jarvis list #12')} shows how that one has changed, and in a private chat who changed it.`,
        `${code('jarvis list')} cu un nume, de exemplu ${code('jarvis list atlas')}, arată numerele. ${code('jarvis list #12')} arată cum s-a schimbat informația cu numărul acela, iar în privat și cine a schimbat-o.`,
      );
      return isAdmin ? say(`${code('jarvis admin')} in a private chat shows who the admins are, and ${code('jarvis help admin')} how the owner chooses them.`, `${code('jarvis admin')}, trimis în privat, arată cine sunt adminii, iar ${code('jarvis ajutor admin')} cum îi alege proprietarul.`) : onlyAdminsText(both);
    default: return undefined;
  }
}

/** Said under an answer that somebody who is no admin holds to be wrong. @param {Say} both */
export const doubtText = (both) => both(
  'I cannot change this for you. If it is wrong, ask in the group who my admins are and tell one of them.',
  'Eu nu pot schimba asta. Dacă nu e bine, întreabă în grup cine sunt adminii mei și spune-i unuia dintre ei.',
);
