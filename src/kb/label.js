import { fold } from './fold.js';

/**
 * Names for the nodes an admin creates by typing a key. `atlas/report-2` becomes "Report 2 Atlas", so an
 * entry never has to define its subject first.
 */

/**
 * Things people ask about by kind, each with its names in English and in Romanian. They mean the same in a
 * question: "când e ședința" finds an entry under `atlas/meeting`.
 */
export const KINDS = [
  ['meeting', 'sedinta', 'intalnire', 'adunare'],
  ['report', 'raport'],
  ['event', 'eveniment'],
  ['training', 'pregatire', 'instruire'],
  ['course', 'curs'],
  ['workshop', 'atelier'],
  ['invoice', 'factura'],
  ['payment', 'plata'],
  ['form', 'formular'],
  ['exam', 'examen'],
  ['project', 'proiect'],
  ['registration', 'inscriere'],
  ['homework', 'tema'],
  ['holiday', 'vacanta'],
  ['leave', 'concediu'],
  ['schedule', 'program'],
  ['timetable', 'orar'],
  ['contract', 'contract'],
  ['parking', 'parcare'],
  ['inventory', 'inventar'],
  ['review', 'review'],
  ['plan', 'plan'],
  ['test', 'test'],
];

// Keys have no diacritics; these are the usual words that need them back.
const SPELLED = { sedinta: 'ședință', intalnire: 'întâlnire', inscriere: 'înscriere', plata: 'plată', factura: 'factură', pregatire: 'pregătire', informatii: 'informații' };

// A name up to this length is read as an acronym (HR, IT); a longer one is a word.
const ACRONYM_MAX = 4;

/** A key segment as it is read: 'sedinta-noua' is 'ședință noua'. */
export const spelled = (segment) => segment.split('-').map((w) => SPELLED[w] ?? w).join(' ');
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const top = (segment) => (segment.length <= ACRONYM_MAX ? segment.toUpperCase() : capital(spelled(segment)));

/**
 * @param {string} key
 * @returns {{ key: string, kind: import('./types.js').NodeKind, label: string }}
 */
export function describeKey(key) {
  const [first, ...rest] = key.split('/');
  if (first === 'room' && rest.length) return { key, kind: 'room', label: rest.join(' ').toUpperCase() };
  if (first === 'group' && rest.length) return { key, kind: 'group', label: `Group ${rest.join('/')}` };
  if (!rest.length) return { key, kind: 'subject', label: top(first) };
  const kind = KINDS.some((names) => names.includes(rest[0].split('-')[0])) ? 'activity' : 'topic';
  return { key, kind, label: `${capital(rest.map(spelled).join(' '))} ${top(first)}` };
}

// Short words that could also be the name of a subject: "LA" and "IT" may be one, "la" and "it" are not.
const EVERYDAY = new Set(
  ('a ai al am ar are as au ca ce cea cei cel cele cu da de din do eu fi ia il in is la le lor ma mai mea mi ne ni nu o or ori pe pt sa sau se si ta te ti tu un va vi vom ' +
    'an at be by if it me my no of on so to up us we').split(' '),
);

/**
 * Whether a name is also an everyday word, so it only counts as a name when written in capitals.
 *
 * @param {string} form
 * @returns {boolean}
 */
export const isEverydayWord = (form) => EVERYDAY.has(fold(form));
