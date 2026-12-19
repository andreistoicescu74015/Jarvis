import { fold, toKey } from './fold.js';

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

/** A key segment as it is read: 'sedinta-noua' is 'ședință noua'. */
export const spelled = (segment) => segment.split('-').map((w) => SPELLED[w] ?? w).join(' ');

/**
 * What a reader sees for a key: the subject, then what it is about, as in "Atlas: ședință săptămânală". It is
 * made when the key is first used, from what the admin typed.
 *
 * @param {string} key
 * @param {{ typed?: string, parent?: string }} [opts]  `typed`: the target as written, with its capitals and
 *   diacritics. `parent`: the label of the key this one extends.
 * @returns {string}
 */
export function labelFor(key, { typed = key, parent } = {}) {
  const depth = key.split('/').length;
  const written = typed.split('/').at(-1).trim();
  const name = toKey(written) === written ? spelled(written) : written;
  if (depth === 1) return name.length <= 2 ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1);
  return `${parent ?? labelFor(key.split('/').slice(0, -1).join('/'))}: ${name}`;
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
