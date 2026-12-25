import { b, code, esc, i, page } from '../core/format.js';
import { addDays } from './calendar.js';
import { fold, toKey } from './fold.js';
import { dayText, fieldText } from './present.js';
import { fieldIn, fieldMeant, linesOf, parseStatements, partsOf, splitStatements, VERBS } from './syntax.js';
import { likelySlot, parseSlot, severalDays, WEEKDAYS } from './when.js';
import { sayIn, WORDS } from './words.js';

/** What is wrong with a change, and how it is written, for the admin who has to correct it. */

const SHOWN = 8;
const QUOTED = 40; // characters of a typed line that is only named
const FREE = ['text', 'note', 'where'];

const c = (text) => code(esc(text));
const cut = (text) => ([...text].length > QUOTED ? `${[...text].slice(0, QUOTED).join('').trimEnd()} [...]` : text);
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// A value of each field, in both languages where they differ. The order is that in which the fields are listed.
const EXAMPLES = {
  when: ['22.01 14:00'],
  where: ['Room 2', 'Sala 2'],
  for: ['101, 102'],
  kind: ['deadline'],
  certainty: ['tentative'],
  until: ['22.01'],
  points: ['10'],
  text: ['Bring a laptop.', 'Aduceți un laptop.'],
  note: ['not on 15 January', 'nu pe 15 ianuarie'],
  url: ['https://example.org'],
  to: ['orion'],
  was: ['15.01 14:00'],
};

// What goes in a field, for somebody who gave it another name.
const HOLDS = {
  when: ['A time goes in', 'Data și ora se scriu'],
  where: ['A place goes in', 'Locul se scrie'],
  for: ['Groups go in', 'Grupele se scriu'],
  kind: ['The kind of thing goes in', 'Felul se scrie'],
  certainty: ['How sure it is goes in', 'Cât e de sigur se scrie'],
  until: ['The last day on which it is shown goes in', 'Ultima zi în care apare se scrie'],
  points: ['Points go in', 'Punctajul se scrie'],
  text: ['Details go in', 'Detaliile se scriu'],
  note: ['A remark goes in', 'O observație se scrie'],
  url: ['An address goes in', 'Adresa se scrie'],
};

/** What people write for the name, which is no field. */
const NAME = ['name', 'nume', 'numele', 'title', 'titlu', 'subject', 'subiect'];

/** And for a day that is left out. */
const LEAVES_OUT = ['except', 'exceptie', 'exceptii', 'skip', 'fara'];

/** One day that is left out, as people write it instead of a note: "not on 20.11", "fără vineri 20.11". */
const LEFT_OUT = /^(?:nu|not|f[aă]r[aă]|except\w*|without|skip)\b:?\s*(?:(?:pe|on)\b:?\s*)?(.+)$/iu;

/** The note for a day that is left out, or undefined when these words are no day. */
function dayOffNote(text, { say, today, lang }) {
  const { slot } = parseSlot(LEFT_OUT.exec(text)?.[1] ?? text, { today });
  const day = slot?.type === 'at' && !slot.dateTo && dayText(slot.date, { today: slot.date, lang });
  return day ? say(`not on ${day}`, `nu pe ${day}`) : undefined;
}

/** An address with the words around it as its name: "Drive: drive.google.com/x". */
function likelyUrl(value) {
  const found = /(?<![\w@.:/-])(https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?)/i.exec(value);
  if (!found) return undefined;
  const name = `${value.slice(0, found.index)} ${value.slice(found.index + found[0].length)}`.replace(/^[\s(]+|[\s=:)]+$/g, '');
  return `${name && `${name} = `}${found[1] ?? 'https://'}${found[2]}`;
}

/** What was typed for a field, or that with a slip put right, when the field can have it. */
function corrected(field, value, today) {
  if (!value || value.length > 500) return undefined;
  if (field === 'to' || field === 'was') return value;
  const slot = () => likelySlot(value, { today }) ?? '';
  const more = {
    when: () => [slot()],
    until: () => [value, slot()].flatMap((t) => t.split(' ').map((_, n, words) => words.slice(0, words.length - n).join(' '))), // without the hours
    for: () => [value.replace(/(\d) *[ ;&+] *(?=\d)/g, '$1, ')],
    points: () => [/\d+(?:[.,]\d{1,2})?/.exec(value)?.[0]],
    url: () => [likelyUrl(value)],
  }[field]?.();
  return [value, ...(more ?? [])].find((v) => v && !parseStatements(`fix #1\n${field}: ${v}`, { today }).errors.length);
}

/** Said about something that was taken out of the answers. */
const goneText = (lineage, say) => say(
  `#${lineage} was taken out of the answers, so it cannot be changed. ${c(`jarvis list #${lineage}`)} shows what it had. To save it again, begin with ${c('add')}.`,
  `#${lineage} a fost scos din răspunsuri, așa că nu mai poate fi schimbat. ${c(`jarvis list #${lineage}`)} arată ce avea. Ca să îl salvezi din nou, începe cu ${c('add')}.`,
);

/** Several days whose end needs its year, with that year: "5 oct - 10 jul" is longer than the time in which a day is looked for. */
function withEndYear(value, today) {
  const years = [0, 1, 2].map((n) => Number(today.slice(0, 4)) + n);
  return years.flatMap((year) => [`${value} ${year}`, `${value}.${year}`]).find((text) => {
    const { slot } = parseSlot(text, { today });
    return slot?.dateTo && slot.date >= addDays(today, -90); // or it would be the year that has passed
  });
}

/** Said when several days stand on one line. */
function severalText(p, { say, today, line }) {
  const days = severalDays(p.value, { today })?.map((day) => line('when', day));
  return days && say(`each day goes on its own line: ${days.join(' and under it ')}.`, `fiecare zi se scrie pe rândul ei: ${days.join(' și sub el ')}.`);
}

// One text for each code. The second argument is what `around` gives, at the end of this file.
const PROBLEMS = {
  // how a change is written
  'unknown-verb': (_, { say, above, either }) => {
    const verbs = ['add', 'update', 'move', 'fix', 'cancel', 'retire'].map(c);
    if (above) {
      return say(
        `after an empty line a new change begins. If this line belongs to the text higher up, remove the empty line. If not, begin it with ${either(verbs)}.`,
        `după un rând gol începe o schimbare nouă. Dacă rândul acesta ține de textul de mai sus, șterge rândul gol. Dacă nu, începe-l cu ${either(verbs)}.`,
      );
    }
    const [add, update, move, fix, cancel, retire] = verbs;
    return say(
      `a change begins with ${add} for something new, with ${update}, ${move} or ${fix} for what is saved, with ${cancel} when it no longer takes place, or with ${retire} to take it out of the answers. ${c('jarvis help form')} shows all of it.`,
      `o schimbare începe cu ${add} pentru ceva nou, cu ${update}, ${move} sau ${fix} pentru ce e salvat, cu ${cancel} când nu mai are loc sau cu ${retire} ca să fie scos din răspunsuri. ${c('jarvis ajutor form')} arată toată forma fixă.`,
    );
  },
  'unexpected-line': (p, x) => {
    const { say, own, above, takes, meant, line } = x;
    const { name } = fieldIn(p.value);
    if (name && (Object.hasOwn(EXAMPLES, name.toLowerCase()) || fieldMeant(name))) {
      if (own.verb) return say('remove the spaces at the start of the line.', 'șterge spațiile de la începutul rândului.');
      if (above) return say(`the empty line above separates it from ${above}. Remove the empty line.`, `rândul gol de deasupra îl desparte de ${above}. Șterge rândul gol.`);
      return say(`write above it what it is about, such as ${c('add atlas/meeting')}.`, `scrie deasupra despre ce e vorba, de exemplu ${c('add atlas/ședință')}.`);
    }
    const dayOff = takes.includes('note') && LEFT_OUT.test(p.value) && dayOffNote(p.value, x);
    if (dayOff) return say(`put it in a note: ${line('note', dayOff)}.`, `pune-l într-o notă: ${line('note', dayOff)}.`);
    const field = ['when', 'url'].find((f) => takes.includes(f) && meant(f, p.value) === p.value) ?? ['text', 'note', 'where', 'to'].find((f) => takes.includes(f));
    if (!field) return PROBLEMS['field-not-allowed'](own, x);
    return say(`put a field in front of it, such as ${line(field, p.value)}.`, `pune un câmp în fața lui, de exemplu ${line(field, p.value)}.`);
  },
  'no-colon': (p, x) => {
    if (!x.takes.includes(p.field)) return PROBLEMS['field-not-allowed']({ ...x.own, value: p.field }, x);
    return x.say(`put a colon after ${c(p.field)}${x.fix(p.field, p.value)}.`, `pune două puncte după ${c(p.field)}${x.fix(p.field, p.value)}.`);
  },
  'bad-target': ({ verb, value }, { say }) => {
    const { keyOnly } = VERBS.get(verb);
    if (/^#\d+$/.test(value) && keyOnly) {
      if (verb === 'add') return say(`a number stands for something that is already saved. To change it, write ${c(`update ${value}`)}.`, `un număr înseamnă ceva salvat deja. Ca să schimbi ceva acolo, scrie ${c(`update ${value}`)}.`);
      return say(`${c(verb)} takes a name and not a number, such as ${c(`${verb} atlas`)}.`, `${c(verb)} primește un nume și nu un număr, de exemplu ${c(`${verb} atlas`)}.`);
    }
    const parts = value.split('/');
    if (parts.length > 3) {
      const short = c(`${verb} ${parts.slice(0, 3).join('/')}`);
      return say(`a name has at most three parts, with ${c('/')} between them: ${short}.`, `un nume are cel mult trei părți, cu ${c('/')} între ele: ${short}.`);
    }
    const name = c(verb === 'link' || verb === 'alias' ? `${verb} atlas` : `${verb} ${say('atlas/meeting', 'atlas/ședință')}`);
    const examples = keyOnly ? name : `${name} ${say('or', 'sau')} ${c(`${verb} #12`)}`;
    return say(`write after ${c(verb)} what it is about, such as ${examples}.`, `scrie după ${c(verb)} despre ce e vorba, de exemplu ${examples}.`);
  },
  'one-line': (p, { say, row }) => {
    const parts = row ? `: ${partsOf(fieldIn(p.value).name ? p.value : row).map((part) => c(cut(part))).join(', ')}` : '';
    return say(`write each part on its own line${parts}.`, `scrie fiecare parte pe rândul ei${parts}.`);
  },
  'unknown-field': (p, x) => {
    const { say, own, takes, typed, times, meant, line, either } = x;
    const field = fieldMeant(p.value);
    if (field ? !takes.includes(field) : !takes.length) return PROBLEMS['field-not-allowed']({ ...own, value: field }, x);
    const none = say(`there is no field ${c(p.value)}.`, `nu există câmpul ${c(p.value)}.`);
    if (NAME.includes(fold(p.value)) && !takes.includes('to')) {
      if (own.verb === 'add') return `${none} ${say(`The name goes on the first line, after ${c('add')}.`, `Numele se scrie pe primul rând, după ${c('add')}.`)}`;
      const old = c(['retire', own.target].filter(Boolean).join(' '));
      return `${none} ${say(
        `A name cannot be changed. Take this one out with ${old}, and save it again with ${c('add')} and the right name.`,
        `Un nume nu poate fi schimbat. Scoate-l pe acesta cu ${old} și salvează din nou cu ${c('add')} și numele potrivit.`,
      )}`;
    }
    if (!field) {
      const fields = Object.keys(EXAMPLES).filter((f) => takes.includes(f) && f !== 'was');
      if (fields.length === 1) return `${none} ${say(`${c(own.verb)} takes only`, `${c(own.verb)} primește doar`)} ${line(fields[0], typed)}.`;
      return `${none} ${say('The fields are', 'Câmpurile sunt')} ${either(fields.map(c), say('and', 'și'))}. ${say(`What fits none of them goes in ${c('text')}.`, `Ce nu se potrivește la niciunul se scrie în ${c('text')}.`)}`;
    }
    if (LEAVES_OUT.includes(fold(p.value))) return `${none} ${say('To leave out one day, write', 'Ca să lași pe dinafară o zi, scrie')} ${line('note', dayOffNote(typed, x))}.`;
    const is = meant(field, typed);
    if (!is && (field === 'kind' || field === 'certainty')) return `${none} ${PROBLEMS['bad-value']({ field }, x)}`;
    if (field === 'when') {
      // The day and the hours can stand on two lines, `date` and `time`.
      const both = times.length > 1 && meant(field, times.join(' '));
      const day = !is && meant(field, `${EXAMPLES.until[0]} ${typed}`);
      if (both || day) return `${none} ${say('The day and the hours go together', 'Ziua și ora se scriu împreună')}${both ? ':' : say(', such as', ', de exemplu')} ${line(field, both || day)}.`;
    }
    const isDue = ['deadline', 'termen'].includes(fold(p.value)) && !own.fields.some((f) => f.name === 'kind');
    const goes = isDue ? say(`Write ${c('kind: deadline')}, and under it`, `Scrie ${c('kind: deadline')} și sub el`) : say(...HOLDS[field]);
    return `${none} ${goes}${is ? '' : say(', for example,', ', de exemplu,')} ${line(field, is)}.`;
  },
  'field-not-allowed': ({ verb, value }, { say, own, typed, today, lang, meant, line }) => {
    const as = (other) => c([other, own.target].filter(Boolean).join(' '));
    if (verb === 'retire') return say(`${c(verb)} takes nothing under it. Leave this line out, or write ${as('update')} to change something.`, `${c(verb)} nu primește nimic sub el. Șterge rândul sau scrie ${as('update')} ca să schimbi ceva.`);
    if (verb === 'move') return say(`${c(verb)} changes only the time and the place. Write ${as('update')} instead of ${as(verb)}.`, `${c(verb)} schimbă doar data, ora și locul. Scrie ${as('update')} în loc de ${as(verb)}.`);
    if (verb === 'cancel' && value === 'when') {
      const { slot } = parseSlot(meant('when', typed), { today });
      const note = line('note', slot?.type === 'at' && !slot.dateTo ? `${say('not on', 'nu pe')} ${dayText(slot.date, { today: slot.date, lang })}` : undefined);
      return say(
        `${c(verb)} is for good, so it takes no ${c('when')}. To leave out one day, write ${as('update')} and under it ${note}.`,
        `${c(verb)} anulează definitiv, așa că nu primește ${c('when')}. Ca să anulezi o singură zi, scrie ${as('update')} și sub el ${note}.`,
      );
    }
    if (verb === 'cancel') {
      const note = value === 'text' ? line('note', typed) : say(`${c('note')}, with the reason`, `${c('note')}, cu motivul`);
      return say(`${c(verb)} is for good and takes only ${note}. To change something, write ${as('update')}.`, `${c(verb)} anulează definitiv și primește doar ${note}. Ca să schimbi ceva, scrie ${as('update')}.`);
    }
    if (verb === 'link' && value === 'url') {
      const url = line(value, meant(value, typed));
      return say(`${c(verb)} only ties two names together. To save an address, write ${as('add')} and under it ${url}.`, `${c(verb)} doar leagă două nume. Ca să salvezi o adresă, scrie ${as('add')} și sub el ${url}.`);
    }
    if (verb === 'link' || verb === 'alias') return say(`${c(verb)} takes only ${c('to')}, with the other names.`, `${c(verb)} primește doar ${c('to')}, cu celelalte nume.`);
    return say(`${c(verb)} has no field ${c(value)}. Leave this line out.`, `${c(verb)} nu are câmpul ${c(value)}. Șterge rândul.`);
  },
  'duplicate-field': (p, { say, own, typed, line }) => {
    const once = say(`${c(p.value)} can be there only once`, `${c(p.value)} poate apărea o singură dată`);
    const before = own.fields.filter((f) => f.line < p.line);
    const times = before.filter((f) => f.name === 'when');
    if (p.value === 'for' && times.length > 1) {
      const time = line('when', `${times.at(-1).lines.join(' ')} (${typed})`);
      return say(`${once}, for all the times. Write the groups of one time after it: ${time}.`, `${once}, pentru toate orele. Grupele unei singure ore se scriu după ea: ${time}.`);
    }
    if (!['for', 'to', ...FREE].includes(p.value)) return say(`${once}. Keep the right one and delete the other.`, `${once}. Păstrează-l pe cel potrivit și șterge-l pe celălalt.`);
    const first = before.find((f) => f.name === p.value);
    const both = first && !['text', 'note'].includes(p.value) ? `: ${line(p.value, `${first.lines.join(' ')}, ${typed}`)}` : '';
    return say(`${once}. Put all of it in the first one${both}.`, `${once}. Pune totul în primul${both}.`);
  },
  'missing-field': (p, { say, own, inText, line, either }) => {
    const until = own.fields.find((f) => f.name === 'until');
    if (until) {
      const when = line('when', until.lines.join(' '));
      return say(`${c('until')} is only the last day on which it is shown. The day itself goes in ${when}.`, `${c('until')} e doar ultima zi în care apare. Data se scrie ${when}.`);
    }
    const [en, ro, ...fields] = {
      add: ['when it is, what there is to know, or an address', 'când e, ce trebuie știut sau o adresă', 'when', 'text', 'url'],
      move: ['the new time or the new place', 'noua dată sau noul loc', 'when', 'where'],
      link: ['the name it goes with', 'numele cu care se leagă', 'to'],
      alias: ['the other names', 'celelalte nume', 'to'],
    }[p.value] ?? ['what changes', 'ce se schimbă', 'when', 'where'];
    const lines = fields.map((f) => line(f));
    const add = c(['add', own.target].filter(Boolean).join(' '));
    const address = p.value === 'link' ? say(` To save an address, write ${add} and under it ${line('url')}.`, ` Ca să salvezi o adresă, scrie ${add} și sub el ${line('url')}.`) : '';
    return `${say(`write under it ${en}, such as`, `scrie dedesubt ${ro}, de exemplu`)} ${lines[1] ? either(lines) : lines[0]}.${address}${inText}`;
  },
  // what a field can have
  'empty-value': (p, { say, own, line }) => {
    const isRemovable = (own.verb === 'update' || own.verb === 'fix') && !['when', 'kind', 'certainty', 'was'].includes(p.field);
    const removes = isRemovable ? say(` ${line(p.field, '-')} takes away what is saved.`, ` ${line(p.field, '-')} scoate ce e salvat.`) : '';
    return say(`there is nothing after the colon. Write it there, such as ${line(p.field)}, or leave the line out.${removes}`, `după două puncte nu e nimic. Completează, de exemplu ${line(p.field)}, sau șterge rândul.${removes}`);
  },
  'bad-value': (p, { say }) => (p.field === 'kind'
    ? say(
      `${c('kind')} can be ${c('event')}, ${c('deadline')}, ${c('rule')}, ${c('link')} or ${c('info')}. It can also be left out.`,
      `${c('kind')} poate fi ${c('event')} (eveniment), ${c('deadline')} (termen), ${c('rule')} (regulă), ${c('link')} sau ${c('info')}. Poate și lipsi.`,
    )
    : say(
      `${c('certainty')} is ${c('confirmed')} when it is sure, and ${c('tentative')} when it is not.`,
      `${c('certainty')} e ${c('confirmed')} când e sigur și ${c('tentative')} când nu e.`,
    )),
  'bad-points': (p, { say, fix }) => say(`write only a number${fix('points', p.value)}.`, `scrie doar un număr${fix('points', p.value)}.`),
  'bad-url': (p, { say, meant, fix }) => (meant('url', p.value)
    ? say(`write it like this${fix('url', p.value)}.`, `scrie așa${fix('url', p.value)}.`)
    : say(`write the whole address, which begins with ${c('https://')}${fix('url')}.`, `scrie adresa întreagă, care începe cu ${c('https://')}${fix('url')}.`)),
  'bad-key': (p, x) => {
    const { say, own, typed = '', line } = x;
    if (p.value.includes('://')) return PROBLEMS['field-not-allowed']({ verb: 'link', value: 'url' }, { ...x, typed: p.value });
    if (p.value === '-' && own.verb === 'alias') return say(`a name cannot be taken away like this. Only ${c('jarvis undo')} takes it back, while it is the last save.`, `un nume nu poate fi scos așa. Doar ${c('jarvis undo')} îl retrage, cât timp e ultima salvare.`);
    const names = line('to', typed.split(',').map((s) => s.trim()).filter(Boolean).join(', '));
    if (!p.value) return say(`there is a comma too many: ${names}.`, `e o virgulă în plus: ${names}.`);
    return say(`${c(p.value)} is not a name. Write names with commas between them, such as ${line('to', 'orion, atlas')}.`, `${c(p.value)} nu e un nume. Scrie nume cu virgule între ele, de exemplu ${line('to', 'orion, atlas')}.`);
  },
  'bad-group': (p, { say, typed = p.value, meant, fix }) => {
    if (meant(p.field, typed)) return say(`put commas between the groups${fix(p.field, typed)}.`, `pune virgule între grupe${fix(p.field, typed)}.`);
    if (p.field === 'when') return say(`only the groups go in parentheses, such as ${c('(101, 102)')}. A place goes in ${c('where')}, and anything else in ${c('note')}.`, `în paranteză se scriu doar grupele, de exemplu ${c('(101, 102)')}. Locul se scrie în ${c('where')}, iar restul în ${c('note')}.`);
    return say(
      `a group is a number, such as ${c('101')} or ${c('101/2')}. If it is for other people, say so in the name, such as ${c('add team leaders/meeting')}.`,
      `o grupă e un număr, de exemplu ${c('101')} sau ${c('101/2')}. Dacă e pentru alți oameni, spune asta în nume, de exemplu ${c('add șefii de echipă/ședință')}.`,
    );
  },
  'bad-when': (p, x) => {
    const { say, meant, line, fix } = x;
    const several = severalText(p, x);
    if (several) return several;
    if (LEFT_OUT.test(p.value)) return say(`to leave out one day, keep the time as it is and write ${line('note', dayOffNote(p.value, x))}.`, `ca să lași pe dinafară o zi, păstrează ora cum e și scrie ${line('note', dayOffNote(p.value, x))}.`);
    if (p.value === '-') return say(`a time cannot be taken away. When the day is not known any more, write ${line('when', 'tbd')}.`, `data nu poate fi scoasă. Când ziua nu se mai știe, scrie ${line('when', 'tbd')}.`);
    const is = meant('when', p.value);
    const every = /^(?:mon|tue|wed|thu|fri|sat|sun)/i.test(p.value) ? 'every' : 'în fiecare';
    const weekly = !p.value.includes('/') && meant('when', `${every} ${p.value}`);
    if (is && weekly) return say(`a weekday needs its date: ${line('when', is)}. If it is every week, write ${line('when', weekly)}.`, `pe lângă ziua săptămânii trebuie și data: ${line('when', is)}. Dacă e în fiecare săptămână, scrie ${line('when', weekly)}.`);
    if (is) return say(`write it like this${fix('when', p.value)}.`, `scrie așa${fix('when', p.value)}.`);
    const list = (...items) => items.map(c).join(', ');
    return say(
      `I do not understand when that is. Examples: ${list('22.01 14:00-16:00', '3-5 feb', 'week 13', 'every fri 16:00')}, or ${c('tbd')} when the day is not known yet.`,
      `nu înțeleg când e. Exemple: ${list('22.01 14:00-16:00', '3-5 feb', 'săptămâna 13', 'în fiecare vineri 16:00')} sau ${c('tbd')} când ziua nu se știe încă.`,
    );
  },
  'bad-date': (p, x) => {
    const { say, today, meant, fix } = x;
    const several = p.field === 'when' && severalText(p, x);
    if (several) return several;
    if (!meant(p.field, p.value) && parseSlot(p.value, { today }).code === 'bad-date') return say('there is no such day. Check the date.', 'nu există o asemenea zi. Verifică data.');
    if (p.field === 'until') return say(`write only a date${fix('until', p.value)}.`, `scrie doar data${fix('until', p.value)}.`);
    return say(`write it like this${fix('when', p.value)}.`, `scrie așa${fix('when', p.value)}.`);
  },
  'weekday-mismatch': (p, { say, cal, lang }) => {
    const { days } = WORDS[lang];
    const typed = new Set(fold(p.value).split(/[^a-z]+/).map((w) => WEEKDAYS.get(w)).filter((n) => n && n !== p.expected));
    const [other] = typed.size === 1 ? typed : [];
    return say(
      `${dayText(p.date, cal)} is a ${days[p.expected - 1]}, ${other ? `not a ${days[other - 1]}` : `but you wrote "${esc(p.value)}"`}. Correct the day or the date.`,
      `${dayText(p.date, cal)} e ${days[p.expected - 1]}, ${other ? `nu ${days[other - 1]}` : `dar ai scris "${esc(p.value)}"`}. Corectează ziua sau data.`,
    );
  },
  'bad-time': (p, x) => {
    const { say, meant, fix } = x;
    const several = severalText(p, x);
    if (several) return several;
    if (meant('when', p.value)) return say(`write it like this${fix('when', p.value)}.`, `scrie așa${fix('when', p.value)}.`);
    return say(
      `after the day I read only the hours, such as ${c('14:00')} or ${c('14:00-16:00')}, and the groups in parentheses, such as ${c('(101)')}. A place goes in ${c('where')}, and anything else in ${c('note')}.`,
      `după zi citesc doar orele, de exemplu ${c('14:00')} sau ${c('14:00-16:00')}, și grupele în paranteză, de exemplu ${c('(101)')}. Locul se scrie în ${c('where')}, iar restul în ${c('note')}.`,
    );
  },
  'reversed-range': (p, { say, today, line }) => {
    const long = withEndYear(p.value, today);
    if (long) return say(`the end has to come after the start. If it does, write its year too: ${line('when', long)}.`, `sfârșitul trebuie să fie după început. Dacă așa e, scrie și anul lui: ${line('when', long)}.`);
    const late = /\d:\d/.test(p.value) ? say(' If it ends after midnight, write only the start.', ' Dacă se termină după miezul nopții, scrie doar începutul.') : '';
    return `${say('the end has to come after the start.', 'sfârșitul trebuie să fie după început.')}${late}`;
  },
  'bad-week': (_, { say }) => say(`the first week is ${c('week 1')}.`, `prima săptămână e ${c('săptămâna 1')}.`),
  // what a change is about
  'unknown-node': (p, { say }) => say(`nothing is saved under the name ${c(p.key)}. Save something there first, with ${c('add')}.`, `nu e nimic salvat sub numele ${c(p.key)}. Salvează întâi ceva acolo, cu ${c('add')}.`),
  'alias-taken': (p, { say }) => {
    const other = toKey(p.form) === p.key ? '' : say(` for ${c(p.key)}`, ` pentru ${c(p.key)}`);
    return say(`the name ${c(p.form)} is already used${other}. Choose another one.`, `numele ${c(p.form)} e folosit deja${other}. Alege altul.`);
  },
  'unknown-entry': (p, { say }) => (p.isGone ? goneText(p.lineage, say) : say(`there is no #${p.lineage}. ${c('jarvis list')} shows the numbers.`, `nu există #${p.lineage}. ${c('jarvis list')} arată numerele.`)),
  'no-entry': (p, { say, own, inText }) => {
    if (/^\d+$/.test(p.key)) return say(`write a number with ${c('#')}: ${c(`${own.verb ?? 'update'} #${p.key}`)}.`, `scrie un număr cu ${c('#')}: ${c(`${own.verb ?? 'update'} #${p.key}`)}.`);
    const list = c(['jarvis list', p.subject].filter(Boolean).join(' '));
    if (p.isPart) return `${say(`${c(p.key)} is not a whole name. ${list} shows the whole names and the numbers.`, `${c(p.key)} nu e un nume întreg. ${list} arată numele întregi și numerele.`)}${inText}`;
    if (p.gone) return goneText(p.gone, say);
    const isNew = own.verb === 'cancel' || own.verb === 'retire' ? '' : say(` Something new begins with ${c('add')}.`, ` Ceva nou începe cu ${c('add')}.`);
    return `${say(`nothing is saved under this name. ${list} shows the names and the numbers.`, `nu e nimic salvat sub numele acesta. ${list} arată numele și numerele.`)}${isNew}${inText}`;
  },
  'ambiguous-entry': (p, { say, cal, more }) => {
    const { shown, hidden } = page(p.entries, { limit: SHOWN });
    const about = (e) => (e.when ? fieldText('when', e.when.map((s) => ({ groups: e.groups, ...s })), cal) : esc(cut(e.text?.split('\n')[0] ?? e.urls[0].url)));
    const rows = [...shown.map((e) => `#${e.lineage}: ${about(e)}`), ...more(hidden)].map((row) => `\n   ${row}`).join('');
    return `${say('more than one is saved under this name. Write the number of the right one instead of the name:', 'sunt mai multe cu numele acesta. În locul numelui scrie numărul potrivit:')}${rows}`;
  },
  'entry-twice': (p, { say }) => say(`#${p.lineage} is already there, higher up in this message. Put everything about it in one place.`, `#${p.lineage} apare deja mai sus în mesaj. Pune tot ce ține de el într-un singur loc.`),
  'nothing-left': (p, { say }) => say(`#${p.lineage} would be left without a time, a text and a link. To take it out of the answers, write ${c(`retire #${p.lineage}`)}.`, `#${p.lineage} ar rămâne fără dată, text și link. Ca să fie scos din răspunsuri, scrie ${c(`retire #${p.lineage}`)}.`),
  'was-mismatch': ({ was, entry }, { say, cal }) => {
    const n = `#${entry.lineage}`;
    const is = was.when ? entry.when && fieldText('when', entry.when, cal) : entry.where && esc(entry.where);
    if (is) return say(`${c('was')} does not fit what is saved for ${n}: ${is}. Correct that line or leave it out.`, `${c('was')} nu se potrivește cu ce e salvat la ${n}: ${is}. Corectează rândul acela sau șterge-l.`);
    return say(`${c('was')} does not fit, because ${n} has no ${was.when ? 'time' : 'place'}. Leave that line out.`, `${c('was')} nu se potrivește, pentru că ${n} nu are ${was.when ? 'nicio dată' : 'niciun loc'}. Șterge rândul acela.`);
  },
  // the confirmation
  'not-admin': (_, { say }) => say('only my admins can change what is saved.', 'doar adminii mei pot schimba ce e salvat.'),
  empty: (_, { say }) => say(`there is no change in that message. ${c('jarvis help save')} shows how to write one.`, `nu e nicio schimbare în mesajul acela. ${c('jarvis ajutor save')} arată cum se scrie una.`),
  expired: (_, { say }) => say('the 15 minutes have passed, so nothing was saved. Send the change again.', 'au trecut cele 15 minute, așa că nu am salvat nimic. Trimite schimbarea din nou.'),
  'nothing-pending': (_, { say }) => say(
    'you have nothing to confirm here. A change waits for 15 minutes, only in the chat where you sent it, and only until you send another one or I restart.',
    'nu ai nimic de confirmat aici. O schimbare așteaptă 15 minute, doar în chatul în care ai trimis-o și doar până trimiți alta sau până repornesc.',
  ),
  'changed-meanwhile': (_, { say }) => say(
    'nothing was saved, because the same thing was changed meanwhile. Send your change again to see what it does now.',
    'nu am salvat nimic, pentru că între timp s-a schimbat același lucru. Trimite schimbarea din nou ca să vezi ce face acum.',
  ),
  'nothing-to-undo': (_, { say }) => say('there is nothing to take back.', 'nu e nimic de retras.'),
};

/**
 * @param {object[]} problems  As the parser and the editor give them.
 * @param {import('./present.js').Cal} cal
 * @param {string} [source]  The text they are about: each problem then begins with its line, as it was typed.
 */
export function problemsText(problems, cal, source) {
  const { today, lang = 'en' } = cal;
  const say = sayIn(lang);
  const rows = source === undefined ? [] : linesOf(source).map((row) => row.trim());
  const statements = splitStatements(source);

  const meant = (field, value) => corrected(field, value, today);
  const line = (field, value) => {
    const [en, ro = en] = EXAMPLES[field];
    return c(`${field}: ${value ? (FREE.includes(field) ? cut(value) : value) : say(en, ro)}`);
  };
  /** The line as it should be, or an example of one. */
  const fix = (field, value) => {
    const is = meant(field, value);
    return `${is ? ':' : say(', such as', ', de exemplu')} ${line(field, is)}`;
  };
  const either = (items, or = WORDS[lang].or) => `${items.slice(0, -1).join(', ')} ${or} ${items.at(-1)}`;
  const more = (hidden) => (hidden ? [i(say(`and ${hidden} more`, `și încă ${hidden}`))] : []);

  /** What a text needs besides the problem: the change its line is in, and what was typed there. */
  const around = (p) => {
    const at = statements.findLastIndex((s) => s.line <= p.line);
    const own = statements[at] ?? { fields: [] };
    const next = statements[at + 1];
    const above = statements.slice(0, Math.max(at, 0)).findLast((s) => s.verb);
    const row = rows[p.line - 1];
    const isTime = (name) => name && (fold(name) === 'when' || fieldMeant(name) === 'when');
    const isUnderText = ['text', 'note'].includes(statements[at - 1]?.fields.at(-1)?.name) && rows[own.line - 2];
    return {
      say, cal, today, lang, meant, line, fix, either, more, own, row,
      takes: (VERBS.get(own.verb) ?? VERBS.get('add')).takes,
      typed: p.code === 'no-colon' ? p.value : row && (fieldIn(row).value ?? row),
      times: rows.slice(own.line - 1, next && next.line - 1).map(fieldIn).filter((f) => isTime(f.name)).map((f) => f.value),
      above: above && c(cut(rows[above.line - 1])),
      inText: isUnderText ? say(' If this line belongs to the text above it, put a space in front of it.', ' Dacă rândul acesta ține de textul de deasupra, pune un spațiu în fața lui.') : '',
      isCutOff: !!next && !next.verb && next.fields.length > 0, // its fields stand after an empty line, which is a problem of its own
    };
  };

  const text = (p) => PROBLEMS[p.code](p, around(p));
  if (problems.length === 1 && !problems[0].line) return capital(text(problems[0]));
  const { shown, hidden } = page(problems.filter((p) => p.code !== 'missing-field' || !around(p).isCutOff), { limit: SHOWN });
  const lines = shown.map((p) => `- ${rows.length ? c(cut(rows[p.line - 1])) : `${say('line', 'rândul')} ${p.line}`}: ${text(p)}`);
  return `${b(say('Nothing was saved:', 'Nu am salvat nimic:'))}\n${[...lines, ...more(hidden)].join('\n')}`;
}
