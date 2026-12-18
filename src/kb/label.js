import { fold } from './fold.js';

/**
 * Names for the nodes an admin creates by typing a key. `tais/test-2` becomes the assessment
 * "Test 2 TAIS", so an announcement never has to define its subject first.
 */

const ASSESSMENT = new Set(['test', 'tema', 'colocviu', 'examen', 'proiect', 'quiz', 'partial', 'restanta', 'referat']);
const ACTIVITY = new Set(['sedinta', 'intalnire', 'raport', 'eveniment', 'inscriere', 'plata', 'formular', 'curs', 'lab', 'laborator', 'seminar', 'consultatii', 'pregatire', 'recuperare', 'prezentare']);

/** The kinds of thing a subject usually has, whether or not anything was announced about them. */
export const TYPES = [...ASSESSMENT, ...ACTIVITY];

// Keys have no diacritics; these are the usual words that need them back.
const SPELLED = { sedinta: 'ședință', intalnire: 'întâlnire', inscriere: 'înscriere', plata: 'plată', partial: 'parțial', restanta: 'restanță', consultatii: 'consultații', pregatire: 'pregătire', marire: 'mărire', contestatii: 'contestații', informatii: 'informații' };

// Subject names are acronyms (MN, TAIS, POO) up to this length; a longer one is a word.
const ACRONYM_MAX = 4;

/** A key segment as it is read: 'pregatire-mn' is 'pregătire mn'. */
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
  if (first === 'group' && rest.length) return { key, kind: 'group', label: `Grupa ${rest.join('/')}` };
  if (!rest.length) return { key, kind: 'subject', label: top(first) };
  const type = rest[0].split('-')[0];
  const kind = ASSESSMENT.has(type) ? 'assessment' : ACTIVITY.has(type) ? 'activity' : 'topic';
  return { key, kind, label: `${capital(rest.map(spelled).join(' '))} ${top(first)}` };
}

// Romanian words that are also subject acronyms, or could be. "CEL" is a subject, "cel" is an article.
const EVERYDAY = new Set(
  'a ai al am ar are as au ca ce cea cei cel cele cu da de din do eu fi ia il in is la le lor ma mai mea mi ne ni nu o or ori pe pt sa sau se si ta te ti tu un va vi vom'.split(' '),
);

/**
 * Whether a name is also an everyday word, so it only counts as a name when written in capitals.
 *
 * @param {string} form
 * @returns {boolean}
 */
export const isEverydayWord = (form) => EVERYDAY.has(fold(form));
