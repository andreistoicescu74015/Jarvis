import { b, code, esc, i } from '../core/format.js';
import { dayOf, weekDates, weekdayOf } from './calendar.js';
import { describeKey } from './label.js';

/**
 * Romanian text for the knowledge base: what an admin confirms and what everyone reads. Everything
 * an admin wrote goes through `esc`.
 */

const DAYS = ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'];
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const KINDS = { event: 'eveniment', deadline: 'termen', rule: 'regulă', link: 'link', grades: 'note', info: 'informație' };

/** '2026-11-19' as '19 noiembrie', with the year only when it is not the current one. */
export function dayText(date, today) {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${today && today.slice(0, 4) !== date.slice(0, 4) ? ` ${y}` : ''}`;
}

/** Two days as '7-20 decembrie' or '30 noiembrie - 6 decembrie': what they share is said once. */
export function rangeText(from, to, today) {
  if (from === to) return dayText(from, today);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}-${dayText(to, today)}`;
  return `${dayText(from, from.slice(0, 4) === to.slice(0, 4) ? from : today)} - ${dayText(to, today)}`;
}

const weekdayText = (date) => DAYS[weekdayOf(date) - 1];
const groupsText = (groups) => (groups.length === 1 ? `grupa ${groups[0]}` : `grupele ${groups.join(', ')}`);

function hours(slot) {
  if (!slot.start) return '';
  return slot.end ? `, ${slot.start}-${slot.end}` : `, ora ${slot.start}`;
}

/**
 * One time of an entry, with the dates of a numbered week when the calendar knows them.
 *
 * @param {import('./types.js').Slot} slot
 * @param {{ weeks: import('./types.js').Week[], today: string }} cal
 */
export function slotText(slot, { weeks, today }) {
  let text;
  if (slot.type === 'at') text = `${weekdayText(slot.date)}, ${dayText(slot.date, today)}${hours(slot)}`;
  else if (slot.type === 'weekly') text = `în fiecare ${DAYS[slot.weekday - 1]}${hours(slot)}`;
  else if (slot.type === 'tbd') text = 'data nu este stabilită';
  else {
    const from = weekDates(slot.weekFrom, weeks);
    const to = weekDates(slot.weekTo, weeks);
    const range = slot.weekFrom === slot.weekTo ? `săptămâna ${slot.weekFrom}` : `săptămânile ${slot.weekFrom}-${slot.weekTo}`;
    text = from && to ? `${range} (${rangeText(from.from, to.to, today)})` : range;
  }
  return slot.groups?.length ? `${text} (${groupsText(slot.groups)})` : text;
}

/** The value of one field as a reader sees it. */
function fieldText(field, value, cal) {
  if (field === 'when') return value.map((s) => slotText(s, cal)).join('; ');
  if (field === 'kind') return KINDS[value];
  if (field === 'certainty') return value === 'tentative' ? 'neconfirmat' : 'confirmat';
  if (field === 'until') return dayText(value, cal.today);
  if (field === 'groups') return value.join(', ');
  if (field === 'urls') return value.map((u) => (u.label ? `${esc(u.label)}: ${u.url}` : u.url)).join('; ');
  return esc(String(value)).replaceAll('\n', '\n   ');
}

const FIELD_NAMES = { kind: 'tip', when: 'când', where: 'unde', groups: 'pentru', certainty: 'siguranță', until: 'valabil până la', points: 'puncte', text: 'text', note: 'mențiune', urls: 'linkuri' };

const CHANGES = { update: 'Actualizez', move: 'Mut', fix: 'Corectez', cancel: 'Anulez', retire: 'Retrag' };

/** One planned step, in full: the author confirms exactly this. */
function stepText(step, cal, labelOf) {
  const name = b(esc(labelOf(step.key)));
  const line = (f, text) => `   ${FIELD_NAMES[f]}: ${text}`;
  if (step.verb === 'alias') return `${name} se mai numește: ${step.to.map(esc).join(', ')}`;
  if (step.verb === 'link') return `Leg ${name} de: ${step.to.map((k) => esc(labelOf(k))).join(', ')}`;
  if (step.verb === 'add') {
    const out = [`Adaug la ${name} (${code(step.key)})`];
    for (const f of Object.keys(FIELD_NAMES)) {
      const assumed = f === 'certainty' && step.after[f] === 'confirmed';
      if (step.after[f] !== undefined && !assumed) out.push(line(f, fieldText(f, step.after[f], cal)));
    }
    if (step.newKeys.length) out.push(`   ${i(`subiect nou: ${step.newKeys.join(', ')}`)}`);
    for (const e of step.similar) out.push(`   ${i(`există deja #${e.lineage} (${KINDS[e.kind]}); dacă se schimbă aceea, folosește update #${e.lineage}`)}`);
    return out.join('\n');
  }
  const out = [`${CHANGES[step.verb]} #${step.before.lineage}, ${name}`];
  for (const f of Object.keys(FIELD_NAMES)) {
    const was = step.before[f] === undefined ? '' : fieldText(f, step.before[f], cal);
    const is = step.after[f] === undefined ? '' : fieldText(f, step.after[f], cal);
    if (was !== is) out.push(line(f, was ? `${is} ${i(`(era: ${was})`)}` : is));
  }
  if (out.length === 1 && step.verb !== 'cancel' && step.verb !== 'retire') out.push(`   ${i('nu se schimbă nimic')}`);
  return out.join('\n');
}

/** A function giving the label of a key, known to the base or not yet. */
export const labeller = (kb) => (key) => kb.node(key)?.label ?? describeKey(key).label;

export function previewText(steps, cal, labelOf) {
  const body = steps.map((s, n) => `${n + 1}. ${stepText(s, cal, labelOf)}`).join('\n');
  return `${body}\n\nScrie ${code('jarvis da')} în 15 minute ca să salvez sau ${code('jarvis nu')} ca să renunț.`;
}

const list = (items) => items.map((x) => code(esc(x))).join(', ');
const WHEN_HELP = `exemple: ${list(['vin 20.11 14:00-16:00', '19.11 23:59', 'week 13-14', 'every fri 16:00', 'tbd'])}`;

/** What each problem means, for the admin who has to correct it. */
const PROBLEMS = {
  // how a statement is written
  'unknown-verb': (p) => `${code(esc(p.value))} nu este o comandă. Începe cu ${list(['add', 'update', 'move', 'fix', 'cancel', 'retire', 'link', 'alias'])}. Dacă rândul ține de textul de deasupra, șterge rândul gol dintre ele`,
  'unexpected-line': (p) => `nu știu de ce ține rândul "${esc(p.value)}"`,
  'bad-target': (p) => `după ${code(p.verb)} scrie despre ce este vorba, de exemplu ${code('atlas/sedinta')}${p.verb === 'add' || p.verb === 'alias' || p.verb === 'link' ? '' : ` sau ${code('#12')}`}`,
  'unknown-field': (p) => `nu există câmpul ${code(esc(p.value))}`,
  'field-not-allowed': (p) => `${code(p.verb)} nu are câmpul ${code(p.value)}`,
  'duplicate-field': (p) => `câmpul ${code(p.value)} apare de două ori`,
  'missing-field': (p) => `${code(p.value)} are nevoie de cel puțin unul dintre câmpurile ${list(p.anyOf)}`,
  'empty-value': (p) => `câmpul ${code(p.field)} este gol`,
  'bad-value': (p) => `${code(p.field)} poate fi ${list(p.allowed)}`,
  'bad-points': () => 'punctajul trebuie să fie un număr',
  'bad-url': () => `un link se scrie ${code('url: Nume = https://...')}`,
  'bad-key': (p) => `"${esc(p.value)}" nu poate fi un nume`,
  'bad-group': (p) => `"${esc(p.value)}" nu este o grupă; scrie ${code('321')} sau ${code('321/2')}`,
  'bad-when': (p) => `nu înțeleg data "${esc(p.value)}"; ${WHEN_HELP}`,
  'bad-date': (p) => `ziua "${esc(p.value)}" nu există`,
  'weekday-mismatch': (p, cal) => `${dayText(p.date, cal.today)} este ${DAYS[p.expected - 1]}, dar ai scris "${esc(p.value)}"`,
  'bad-time': (p) => `nu înțeleg ora din "${esc(p.value)}"; scrie ${code('14:00')} sau ${code('14:00-16:00')}`,
  'reversed-range': (p) => `în "${esc(p.value)}" sfârșitul nu este după început`,
  'bad-week': () => 'săptămânile se numără de la 1',
  // what a statement refers to
  'unknown-node': (p) => `nu știu ce este ${code(p.key)}; adaugă întâi ceva despre el`,
  'alias-taken': (p) => `"${esc(p.form)}" înseamnă deja ${code(p.key)}`,
  'unknown-entry': (p) => `nu există #${p.lineage}`,
  'no-entry': (p) => `nu am nimic la ${code(p.key)}`,
  'ambiguous-entry': (p) => `la ${code(p.key)} sunt mai multe: ${p.entries.map((e) => `#${e.lineage} (${KINDS[e.kind]})`).join(', ')}. Scrie numărul, de exemplu ${code(`update #${p.entries[0].lineage}`)}`,
  'entry-twice': (p) => `#${p.lineage} apare de două ori; pune toate schimbările la un loc`,
  'was-mismatch': (p, cal) => `la #${p.entry.lineage} nu este "${p.was.when ? slotText(p.was.when[0], cal) : esc(p.was.where)}", ci ${p.was.when ? fieldText('when', p.entry.when ?? [], cal) || 'fără dată' : esc(p.entry.where ?? 'fără loc')}`,
  // the confirmation
  'not-admin': () => 'doar adminii pot schimba anunțurile',
  empty: () => 'nu ai scris nimic de salvat',
  expired: () => 'au trecut 15 minute; trimite anunțul din nou',
  'nothing-pending': () => 'nu ai niciun anunț de confirmat aici',
  'changed-meanwhile': () => 'anunțurile s-au schimbat între timp; trimite-l din nou ca să vezi ce se salvează',
  'nothing-to-undo': () => 'nu am ce anula',
};

const SHOWN_PROBLEMS = 8;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function problemsText(problems, cal) {
  const text = (p) => `${p.line ? `rândul ${p.line}: ` : ''}${PROBLEMS[p.code](p, cal)}.`;
  if (problems.length === 1 && !problems[0].line) return capital(text(problems[0]));
  const lines = problems.slice(0, SHOWN_PROBLEMS).map((p) => `- ${text(p)}`);
  if (problems.length > SHOWN_PROBLEMS) lines.push(i(`și încă ${problems.length - SHOWN_PROBLEMS}`));
  return `${b('Nu am salvat nimic')}\n${lines.join('\n')}`;
}

/** The content of an entry on one line. */
function summary(e, cal) {
  const what = [e.when && fieldText('when', e.when, cal), e.where && esc(e.where), e.text && esc(e.text.split('\n')[0].slice(0, 80))];
  return what.filter(Boolean).join('; ') || (e.urls ?? []).map((u) => u.url).join(' ');
}

/** Entries as an admin manages them: with the number and the key to type. */
export function entriesText(entries, cal) {
  return entries.map((e) => `- #${e.lineage} ${code(e.key)} ${i(KINDS[e.kind] + (e.status === 'cancelled' ? ', anulat' : ''))}: ${summary(e, cal)}`).join('\n');
}

const DONE = { add: 'adăugat', update: 'actualizat', move: 'mutat', fix: 'corectat', cancel: 'anulat', retire: 'retras', undo: 'readus la ce era' };

/** Every version of one entry, oldest first. */
export function historyText(versions, cal) {
  return versions.map((e) => `- ${DONE[e.change]} pe ${dayText(dayOf(e.at), cal.today)}: ${summary(e, cal)}`).join('\n');
}
