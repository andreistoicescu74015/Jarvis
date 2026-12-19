/**
 * The language in which admins edit the knowledge base: text to operations, and an operation back to
 * its canonical text. A statement is a `verb target` line and the `field: value` lines under it; a
 * blank line or the next verb line ends it.
 *
 *     move atlas/meeting
 *     was: week 11-12
 *     when: week 13-14
 */

import { toKey } from './fold.js';
import { formatDate, formatSlot, parseDate, parseGroups, parseSlot } from './when.js';

const ENTRY_FIELDS = ['kind', 'when', 'where', 'for', 'certainty', 'until', 'points', 'text', 'note', 'url'];
const FIELDS = [...ENTRY_FIELDS, 'to', 'was'];
const REPEATABLE = ['when', 'url'];
const MULTILINE = ['text', 'note'];
// What `-` takes away in a change, with the name of the field in an op.
const REMOVABLE = { where: 'where', for: 'groups', until: 'until', points: 'points', text: 'text', note: 'note', url: 'urls' };

const CLOSED = {
  kind: ['event', 'deadline', 'rule', 'link', 'info'],
  certainty: ['confirmed', 'tentative'],
};

// `needs`: at least one of these fields. `keyOnly`: the statement names a node, so a lineage number
// cannot be its target.
const CHANGE = { takes: [...ENTRY_FIELDS, 'was'], needs: ENTRY_FIELDS };
const NAMING = { takes: ['to'], needs: ['to'], keyOnly: true };
const VERBS = new Map(
  Object.entries({
    add: { takes: ENTRY_FIELDS, needs: ['when', 'text', 'url'], keyOnly: true },
    update: CHANGE,
    move: { takes: ['when', 'where', 'was'], needs: ['when', 'where'] },
    fix: CHANGE,
    cancel: { takes: ['note', 'was'], needs: [] },
    retire: { takes: [], needs: [] },
    link: NAMING,
    alias: NAMING,
  }),
);

// `name: value`, also with the WhatsApp bold markers: `*name:* value` and `*name*: value`. The closing
// star counts only when there is an opening one, so `text: *Important* ...` keeps its own.
const FIELD_LINE = /^(?:\*(\p{L}+)(?:\*\s*:|\s*:\*)|(\p{L}+)\s*:)\s*(.*)$/u;

/**
 * Read every statement in `text`. A statement with an error gives no op; the others still do.
 *
 * Errors are data, in line order: `{ line, code, value, ...details }`. `value` is what was typed.
 *
 * About the shape of a statement:
 * - unknown-verb: `value` is the first word of a line that should start a statement
 * - unexpected-line: `value` is a line that belongs to nothing: an indented line with no field above,
 *   a field with no statement above, or a second line under a field that takes one
 * - bad-target: not a key, nor `#12` where the verb allows it; `verb`
 * - unknown-field: `value` is the name
 * - one-line: `value` is the statement whose fields stand on the line of its verb
 * - field-not-allowed: `value` is the name; `verb`
 * - duplicate-field: `value` is the name of a field that takes one value
 * - missing-field: `value` is the verb; `anyOf` lists the fields of which it needs one
 *
 * About a value, each with the `field` it was given to:
 * - empty-value
 * - bad-value: `allowed` lists the accepted values
 * - bad-points: not a number from 0 to 9999.99
 * - bad-url: no http or https address, or something after it
 * - bad-key: `value` is the item of `to` that is not a key, or is empty
 * - bad-group: `value` is the item that is not a group
 * - bad-when, bad-date, weekday-mismatch (`expected`, `date`), bad-time, reversed-range, bad-week: see
 *   parseSlot in when.js; bad-date is also an `until` that is not a day on its own
 *
 * @param {string} text
 * @param {{ today: string }} opts  The current day, which decides the year of a date without one.
 * @returns {{ ops: import('./types.js').Op[], errors: { line: number, code: string, value: string }[] }}
 */
export function parseStatements(text, { today }) {
  // Control characters would cut a text short in the database, where nobody sees it.
  const statements = splitStatements(String(text ?? '').replace(/(?![\n\r\t])\p{Cc}/gu, ''));
  const ops = [];
  for (const statement of statements) {
    const op = readStatement(statement, today);
    if (!statement.errors.length) ops.push(op);
    statement.errors.sort((a, b) => a.line - b.line);
  }
  return { ops, errors: statements.flatMap((s) => s.errors) };
}

/**
 * Sort the lines into statements and their fields, without reading the values. A line that should
 * start a statement and does not still opens one, with no verb, so that the fields under it are
 * checked instead of each being reported as out of place.
 */
function splitStatements(text) {
  const statements = [];
  let statement = null;
  let field = null;
  for (const [i, raw] of text.split(/\r\n?|[\n\u2028\u2029]/).entries()) {
    const line = i + 1;
    const content = raw.trim();
    if (!content) {
      statement = null;
      continue;
    }
    if (statement && /^\s/.test(raw)) {
      if (field) field.lines.push(content);
      else statement.errors.push({ line, code: 'unexpected-line', value: content });
      continue;
    }

    const [, first, rest] = /^(\S+)\s*(.*)$/.exec(content);
    const verb = first.toLowerCase();
    const [, boldName, plainName, value] = FIELD_LINE.exec(content) ?? [];
    const name = (boldName ?? plainName)?.toLowerCase();
    const isField = FIELDS.includes(name);

    if (VERBS.has(verb) || !statement) {
      statement = { line, fields: [], errors: [] };
      statements.push(statement);
      field = null;
      if (VERBS.has(verb)) {
        Object.assign(statement, { verb, target: rest });
        continue;
      }
      statement.errors.push(
        isField ? { line, code: 'unexpected-line', value: content } : { line, code: 'unknown-verb', value: first },
      );
      if (!isField) continue;
    }

    if (isField) {
      field = { name, line, lines: [value] };
      statement.fields.push(field);
    } else if (MULTILINE.includes(field?.name)) {
      field.lines.push(content);
    } else if (name) {
      statement.errors.push({ line, code: 'unknown-field', value: boldName ?? plainName });
      field = { lines: [] }; // takes the indented lines under it, which are not errors of their own
    } else {
      statement.errors.push({ line, code: 'unexpected-line', value: content });
    }
  }
  return statements;
}

/** Read the target and the values of one statement; what is wrong goes to `statement.errors`. */
function readStatement({ line, verb, target, fields, errors }, today) {
  const op = { verb, target: undefined, fields: {}, line };
  const rules = VERBS.get(verb);
  if (rules) {
    op.target = readTarget(target, verb, rules.keyOnly);
    const inline = new RegExp(`^(\\S.*?)\\s+(?:${FIELDS.join('|')})\\s*:`, 'i').exec(target);
    if (inline) {
      errors.push({ line, code: 'one-line', value: `${verb} ${inline[1]}` });
      return op;
    }
    if (!op.target) errors.push({ line, code: 'bad-target', value: target, verb });
    if (rules.needs.length && !fields.some((f) => rules.needs.includes(f.name))) {
      errors.push({ line, code: 'missing-field', value: verb, anyOf: rules.needs });
    }
  }
  const seen = new Set();
  for (const { name, line, lines } of fields) {
    const repeated = seen.has(name) && !REPEATABLE.includes(name);
    seen.add(name);
    if (rules && !rules.takes.includes(name)) {
      errors.push({ line, code: 'field-not-allowed', value: name, verb });
    } else if (repeated) {
      errors.push({ line, code: 'duplicate-field', value: name });
    } else {
      const value = MULTILINE.includes(name) ? lines.join('\n').trim() : lines.join(' ').replace(/\s+/g, ' ').trim();
      const removes = value === '-' && rules === CHANGE && REMOVABLE[name];
      if (removes) op.fields[removes] = null;
      const problem = removes ? undefined : value ? readValue(op, name, value, today) : { code: 'empty-value' };
      if (problem) errors.push({ line, value, field: name, ...problem });
    }
  }
  return op;
}

/** A key as toKey gives it. toKey would turn '#12' into the key '12', so a number is refused here. */
const readKey = (text) => (text.startsWith('#') ? '' : toKey(text));

/**
 * The key a written target means, with the way it was written when that says more than the key: the first
 * use of a key gives it its name.
 *
 * @param {string} text
 * @returns {{ key: string, name?: string } | undefined}
 */
export function keyTarget(text) {
  const name = text.replace(/\s+/g, ' ').trim();
  const key = readKey(name);
  return key ? { key, ...(name !== key && { name }) } : undefined;
}

function readTarget(text, verb, keyOnly) {
  const number = !keyOnly && /^#([1-9]\d{0,8})$/.exec(text);
  if (number) return { lineage: Number(number[1]) };
  const target = keyTarget(text);
  return target && (verb === 'add' ? target : { key: target.key });
}

/** Put one value into the op. Returns `{ code, ...details }` when it cannot be read. */
function readValue(op, name, value, today) {
  const { fields } = op;
  switch (name) {
    case 'kind':
    case 'certainty': {
      const word = value.toLowerCase();
      if (!CLOSED[name].includes(word)) return { code: 'bad-value', allowed: CLOSED[name] };
      fields[name] = word;
      return undefined;
    }
    case 'when': {
      const { ok, slot, ...problem } = parseSlot(value, { today });
      if (!ok) return problem;
      (fields.when ??= []).push(slot);
      return undefined;
    }
    case 'for': {
      const { ok, groups, ...problem } = parseGroups(value);
      if (!ok) return problem;
      fields.groups = groups;
      return undefined;
    }
    case 'until': {
      const { ok, ...read } = parseDate(value, { today });
      if (!ok) return read;
      fields.until = read.date;
      return undefined;
    }
    case 'points':
      if (!/^\d{1,4}(?:[.,]\d{1,2})?$/.test(value)) return { code: 'bad-points' };
      fields.points = Number(value.replace(',', '.'));
      return undefined;
    case 'url': {
      const link = readUrl(value);
      if (!link) return { code: 'bad-url' };
      (fields.urls ??= []).push(link);
      return undefined;
    }
    case 'to':
      return readTo(op, value);
    case 'was': {
      const { ok, slot } = parseSlot(value, { today });
      op.was = ok ? { when: [slot] } : { where: value };
      return undefined;
    }
    default: // where, text, note: as written
      fields[name] = value;
      return undefined;
  }
}

/** 'label = https://...' or only the address, which then has an empty label. */
function readUrl(value) {
  const isUrl = (s) => /^https?:\/\/\S+$/i.test(s) && URL.canParse(s);
  if (isUrl(value)) return { label: '', url: value };
  // The first `=` with an address after it, because a label and an address can both contain one.
  const split = /\s*=\s*(?=https?:\/\/)/i.exec(value);
  const url = split && value.slice(split.index + split[0].length);
  return url && isUrl(url) ? { label: value.slice(0, split.index), url } : undefined;
}

function readTo(op, value) {
  const items = value.split(',').map((s) => s.trim());
  op.to = op.verb === 'link' ? items.map(readKey) : items;
  const bad = op.to.indexOf('');
  return bad < 0 ? undefined : { code: 'bad-key', value: items[bad] };
}

/**
 * The canonical text of an op, which `parseStatements` reads back to the same op. It takes what the
 * parser gives: a text or note without blank lines, and one time or one place in `was`.
 *
 * @param {import('./types.js').Op} op
 * @returns {string}
 */
export function formatOp({ verb, target, fields, to, was }) {
  // Every line after the first is indented, so that one that looks like a field or a verb stays text.
  const block = (text) => text?.replaceAll('\n', '\n  ');
  const removed = Object.entries(REMOVABLE).filter(([, f]) => fields[f] === null).map(([name]) => [name, '-']);
  const lines = [
    ['was', was?.when ? formatSlot(was.when[0]) : was?.where],
    ['kind', fields.kind],
    ...(fields.when ?? []).map((slot) => ['when', formatSlot(slot)]),
    ['where', fields.where],
    ['for', fields.groups?.join(', ')],
    ['certainty', fields.certainty],
    ['until', fields.until && formatDate(fields.until)],
    ['points', fields.points],
    ['text', block(fields.text)],
    ['note', block(fields.note)],
    ...(fields.urls ?? []).map(({ label, url }) => ['url', label ? `${label} = ${url}` : url]),
    ['to', to?.join(', ')],
    ...removed,
  ];
  const written = lines.filter(([, value]) => value !== undefined && value !== null).map(([name, value]) => `${name}: ${value}`);
  return [`${verb} ${target.name ?? target.key ?? `#${target.lineage}`}`, ...written].join('\n');
}
