import { fold, toKey } from './fold.js';

/** Lines of words that mean the same: in English before the bar, in Romanian after it, the usual one first. */
const inBoth = (lines) => lines.trim().split('\n').map((line) => { const [en, ro] = line.split('|').map((side) => side.trim().split(' ')); return { en, ro }; });

/**
 * Things people ask about by kind. The names of a kind mean the same in a question: "când e ședința" finds an
 * entry under `atlas/meeting`.
 */
export const KINDS = inBoth(`
meeting meet | sedinta intalnire adunare
report | raport referat
event | eveniment
training | pregatire instruire antrenament
course class lecture | curs
seminar | seminar
laboratory lab | laborator
workshop | atelier
invoice bill | factura
payment | plata
budget | buget
form | formular
application request | cerere
certificate | adeverinta certificat
scholarship grant | bursa
exam examination | examen
project | proiect
registration enrolment signup | inscriere
homework assignment | tema
holiday vacation | vacanta
leave | concediu
audit inspection | audit control verificare inspectie
launch release | lansare
schedule timetable | program orar
contract | contract
parking garage | parcare garaj
inventory stock stocktaking | inventar stoc
review | review recenzie
plan | plan
test quiz | test
presentation | prezentare
conference | conferinta
interview | interviu
competition contest | concurs
trip | excursie
camp | tabara
visit | vizita
party | petrecere
survey questionnaire | chestionar sondaj
password | parola
salary | salariu`);

/** What the subjects of a school or an office are called in the other language, and other words of that kind. */
export const OTHER_WORDS = inBoth(`
mathematics maths math | matematica mate
algebra | algebra
geometry | geometrie
statistics | statistica
physics | fizica
chemistry | chimie
biology | biologie
medicine | medicina
history | istorie
geography | geografie
philosophy | filosofie filozofie
psychology | psihologie
economics economy | economie
law | drept
music | muzica
drawing | desen
sport | sport
volleyball | volei
football soccer | fotbal
basketball | baschet
swimming | inot
chess | sah
dance | dans
choir | cor
theatre theater | teatru
literature | literatura
essay | eseu
programming coding | programare
informatics computing | informatica
network | retea
electronics | electronica
mechanics | mecanica
language | limba
english | engleza
french | franceza
german | germana
spanish | spaniola
italian | italiana
romanian | romana
new | nou
office | birou sediu
move moving relocation | mutare mutam
building | cladire
entrance | intrare
floor | etaj
room hall | sala camera
field court | teren
kitchen | bucatarie
canteen cafeteria | cantina
library | biblioteca
reception lobby | receptie hol
archive | arhiva
warehouse storage | depozit magazie
lift elevator | lift ascensor
stairs | scara
secretariat secretary | secretariat secretara
accounting | contabilitate
management | conducere
administration | administratie
maintenance | intretinere mentenanta
cleaning | curatenie
repair | reparatie
safety security | siguranta securitate
fire | incendiu
evacuation | evacuare
insurance | asigurare
health | sanatate
doctor medical | medic doctor medical
expense reimbursement refund | decont cheltuiala
purchase | achizitie
order | comanda
offer | oferta
delivery | livrare
supplies | consumabile
equipment | echipament
furniture | mobila
computer | calculator
printer | imprimanta
projector | proiector
phone telephone | telefon
badge card | legitimatie ecuson cartela card
key | cheie cheia chei cheile
car | masina
document paper | document act hartie
folder file | dosar fisier
signature | semnatura
stamp | stampila
announcement notice | anunt
contact support helpdesk | contact suport asistenta
evaluation assessment | evaluare
internship | practica stagiu
rehearsal practice | repetitie
trainee intern | stagiar
visitor guest | vizitator musafir oaspete
client customer | client
supplier vendor | furnizor
sales | vanzari
colleague | coleg
team | echipa
teacher professor | profesor
employee | angajat
faculty | facultate
university | universitate
school | scoala
dormitory dorm | camin
lunch | pranz
dinner | cina
monday | luni
tuesday | marti
wednesday | miercuri
thursday | joi
friday | vineri
saturday | sambata
sunday | duminica
spring | primavara
summer | vara
autumn | toamna
winter | iarna
christmas | craciun
session | sesiune
result | rezultat
retake resit | restanta reexaminare
fee tax | taxa
attendance | prezenta
rule regulation | regula regulament
address | adresa
department | departament
easter | paste`);

/** The words of both lists as they stand there. */
export const USUAL_NAMES = new Set([...KINDS, ...OTHER_WORDS].flatMap(({ en, ro }) => [...en, ...ro]));

// Keys have no diacritics; these are the usual words that need them back.
const SPELLED = new Map(Object.entries({
  sedinta: 'ședință', intalnire: 'întâlnire', inscriere: 'înscriere', plata: 'plată', factura: 'factură', pregatire: 'pregătire', informatii: 'informații',
  adeverinta: 'adeverință', bursa: 'bursă', tema: 'temă', vacanta: 'vacanță', conferinta: 'conferință', vizita: 'vizită', parola: 'parolă',
  tabara: 'tabără', inspectie: 'inspecție',
}));

/** A key segment as it is read: 'sedinta-noua' is 'ședință noua'. */
export const spelled = (segment) => segment.split('-').map((w) => SPELLED.get(w) ?? w).join(' ');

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
  ('a ai al am ar are as au ca cat ce cea cei cel cele cine cu cum da dar de din do ea ei el era eu fi ia iar il in is la le lor lui ma mai mea mi ne ni noi nu o or ori pe pt sa sau se si ta te ti tot tu un va vi voi vom ' +
    'all an and any at be but by can did does for get go had has have he her his how if it its me my no not now of off on our out she so the they this to up us was we were what when who why will you your').split(' '),
);

/**
 * Whether a name is also an everyday word, so it only counts as a name when written in capitals.
 *
 * @param {string} form
 * @returns {boolean}
 */
export const isEverydayWord = (form) => EVERYDAY.has(fold(form));

/** A label the way a question finds it: in small letters, and in capitals each name that is also an everyday word. */
export const inQuestion = (label) => label.split(': ').map((name) => (isEverydayWord(name) ? fold(name).toUpperCase() : name.toLowerCase())).join(' ');
