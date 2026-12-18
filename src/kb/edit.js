import { fold, toKey } from './fold.js';
import { describeKey, isEverydayWord } from './label.js';
import { parseStatements } from './syntax.js';
import { formatSlot } from './when.js';

/**
 * Editing the knowledge base: a statement is planned without writing anything, shown to its author,
 * and written only when the same person confirms it in the same chat. What was confirmed is what is
 * written: if the base changed in between and the plan would come out different, the confirmation is refused.
 *
 * Problems are data (`{ code, line, ... }`); `present.js` turns them into text.
 */

const CONFIRM_MS = 15 * 60_000;
const FIELDS = ['kind', 'when', 'where', 'groups', 'certainty', 'until', 'points', 'text', 'note', 'urls'];

const fieldsOf = (entry) => Object.fromEntries(FIELDS.filter((f) => entry[f] !== undefined).map((f) => [f, entry[f]]));

/** The key a typed target means: the key itself, or the one its subject is an alias of. */
function canonicalKey(key, kb) {
  if (kb.node(key)) return key;
  const [first, ...rest] = key.split('/');
  const alias = kb.aliases().find((a) => toKey(a.form) === first);
  return alias ? [alias.key, ...rest].join('/') : key;
}

/** Whether what the admin believes is stored matches the entry; for a time, one of its times. */
function guardHolds(was, entry) {
  const times = new Set((entry.when ?? []).map(formatSlot));
  if (was.when && !was.when.every((s) => times.has(formatSlot(s)))) return false;
  if (was.where && !fold(entry.where).includes(fold(was.where))) return false;
  return true;
}

/** The kind of an entry whose author did not say: what its fields make it. */
function kindOf({ kind, when, urls, text }) {
  if (kind) return kind;
  if (when) return 'event';
  return urls && !text ? 'link' : 'info';
}

/**
 * Work out what a list of statements would do.
 *
 * @param {import('./types.js').Op[]} ops
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @returns {{ steps: object[], problems: object[] }}
 */
export function planOps(ops, kb) {
  const steps = [];
  const problems = [];
  const created = new Set(); // keys earlier statements of this message create
  const touched = new Set(); // lineages they revise
  const named = new Map(kb.aliases().map((a) => [fold(a.form), a.key])); // folded form -> key
  const missing = (key) => !kb.node(key) && !created.has(key);

  for (const op of ops) {
    const problem = (code, details = {}) => problems.push({ code, line: op.line, ...details });

    if (op.verb === 'add') {
      const key = canonicalKey(op.target.key, kb);
      const fields = { certainty: 'confirmed', ...op.fields, kind: kindOf(op.fields) };
      const newKeys = key.split('/').map((_, n, all) => all.slice(0, n + 1).join('/')).filter((k) => missing(k) && k !== 'room' && k !== 'group');
      for (const k of newKeys) created.add(k);
      steps.push({ verb: 'add', key, newKeys, after: fields, similar: kb.heads({ keys: [key] }).filter((e) => e.kind === fields.kind) });
      continue;
    }

    if (op.verb === 'alias' || op.verb === 'link') {
      const key = canonicalKey(op.target.key, kb);
      if (missing(key)) {
        problem('unknown-node', { key });
        continue;
      }
      let to = op.to;
      const before = problems.length;
      if (op.verb === 'link') {
        to = to.map((k) => canonicalKey(k, kb));
        for (const k of to.filter(missing)) problem('unknown-node', { key: k });
      } else {
        for (const form of to) {
          const owner = named.get(fold(form)) ?? (missing(toKey(form)) ? key : toKey(form));
          if (owner === key) named.set(fold(form), key);
          else problem('alias-taken', { form, key: owner });
        }
      }
      if (problems.length === before) steps.push({ verb: op.verb, key, to });
      continue;
    }

    let before;
    if ('lineage' in op.target) {
      before = kb.head(op.target.lineage);
      if (!before || before.status === 'retired') {
        problem('unknown-entry', { lineage: op.target.lineage });
        continue;
      }
    } else {
      const key = canonicalKey(op.target.key, kb);
      const found = kb.heads({ keys: [key] });
      if (found.length !== 1) {
        problem(found.length ? 'ambiguous-entry' : 'no-entry', { key, entries: found });
        continue;
      }
      before = found[0];
    }
    if (touched.has(before.lineage)) {
      problem('entry-twice', { lineage: before.lineage });
      continue;
    }
    touched.add(before.lineage);
    if (op.was && !guardHolds(op.was, before)) {
      problem('was-mismatch', { was: op.was, entry: before });
      continue;
    }
    const status = { cancel: 'cancelled', retire: 'retired' }[op.verb] ?? 'active';
    steps.push({ verb: op.verb, key: before.key, before, after: { ...fieldsOf(before), ...op.fields }, status });
  }
  return { steps, problems };
}

/** Write a plan inside a batch. */
function write(tx, steps) {
  for (const s of steps) {
    if (s.verb === 'add') {
      for (const k of s.newKeys) tx.ensureNode(describeKey(k));
      tx.add(s.key, s.after);
    } else if (s.verb === 'alias') {
      for (const form of s.to) tx.addAlias(form, s.key, { exact: isEverydayWord(form) });
    } else if (s.verb === 'link') {
      for (const k of s.to) tx.addEdge(s.key, 'related', k);
    } else {
      tx.revise(s.before.lineage, s.verb, s.after, s.status);
    }
  }
}

/**
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {{ isAdmin: (id: string) => boolean, today: () => string, now?: () => number }} opts
 *   `isAdmin` is asked again here, at both steps: the author may lose the role between them.
 */
export function createEditor(kb, { isAdmin, today, now = () => Date.now() }) {
  const pending = new Map(); // chat + author -> { source, ops, shown, expires }
  const slot = ({ by, chatId }) => `${chatId}|${by}`;

  /** Plan a message of statements and keep the plan for its author to confirm. */
  function propose(who, source) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    pending.delete(slot(who)); // a new message replaces what was waiting, also when it has errors
    const { ops, errors } = parseStatements(source, { today: today() });
    if (errors.length) return { problems: errors };
    const { steps, problems } = planOps(ops, kb);
    if (problems.length) return { problems };
    if (!steps.length) return { problems: [{ code: 'empty' }] };
    pending.set(slot(who), { source, ops, shown: JSON.stringify(steps), expires: now() + CONFIRM_MS });
    return { steps };
  }

  /** Write what the author was shown. */
  function confirm(who) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    const plan = pending.get(slot(who));
    pending.delete(slot(who));
    if (!plan || plan.expires < now()) return { problems: [{ code: plan ? 'expired' : 'nothing-pending' }] };
    const { steps } = planOps(plan.ops, kb);
    if (JSON.stringify(steps) !== plan.shown) return { problems: [{ code: 'changed-meanwhile' }] };
    kb.batch({ ...who, source: plan.source }, (tx) => write(tx, steps));
    return { steps };
  }

  /** Forget what the author was shown. @returns {boolean} whether there was anything. */
  const drop = (who) => pending.delete(slot(who));

  /** Revert the last confirmed message, whoever sent it. */
  function undo(who) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    const undone = kb.undo(who);
    return undone ? { undone } : { problems: [{ code: 'nothing-to-undo' }] };
  }

  return { propose, confirm, drop, undo };
}
