import { fold, toKey } from './fold.js';
import { isEverydayWord, labelFor } from './label.js';
import { parseStatements } from './syntax.js';
import { weekDates } from './calendar.js';
import { formatSlot } from './when.js';

/**
 * Editing the knowledge base: a statement is planned without writing anything, shown to its author,
 * and written only when the same person confirms it in the same chat. What was confirmed is what is
 * written: if the base changed in between and the plan would come out different, the confirmation is refused.
 *
 * Problems are data (`{ code, line, ... }`); `problems.js` turns them into text.
 */

const CONFIRM_MS = 15 * 60_000;
const FIELDS = ['kind', 'when', 'where', 'groups', 'certainty', 'until', 'points', 'text', 'note', 'urls'];

const fieldsOf = (entry) => Object.fromEntries(FIELDS.filter((f) => entry[f] !== undefined).map((f) => [f, entry[f]]));

/**
 * The key a typed target means: the key itself, or the one its subject is an alias of.
 *
 * @param {string} key
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {Iterable<[string, string]>} [names]  Folded form and key of the aliases.
 */
export function canonicalKey(key, kb, names = kb.aliases().map((a) => [a.form, a.key])) {
  if (kb.node(key)) return key;
  const [first, ...rest] = key.split('/');
  const alias = [...names].find(([form]) => toKey(form) === first);
  return alias ? [alias[1], ...rest].join('/') : key;
}

/** Whether what the admin believes is stored matches the entry; for a time, one of its times. */
function guardHolds(was, entry) {
  const written = (slot, whose) => formatSlot(whose ? slot : { ...slot, groups: undefined });
  const holds = (s) => (entry.when ?? []).some((t) => written(t, s.groups) === written(s, s.groups));
  if (was.when && !was.when.every(holds)) return false;
  const words = (text) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `; // "Room 2" is not in "Room 22"
  if (was.where && !words(entry.where).includes(words(was.where))) return false;
  return true;
}

/** The kind of an entry whose author did not say: what its fields make it. */
export function kindOf({ kind, when, urls, text }) {
  if (kind) return kind;
  if (when) return 'event';
  return urls && !text ? 'link' : 'info';
}

/**
 * Work out what a list of statements would do.
 *
 * @param {import('./types.js').Op[]} ops
 * @param {ReturnType<import('../store/kb.js').createKb>} kb
 * @param {string} today
 * @returns {{ steps: object[], problems: object[] }}
 */
export function planOps(ops, kb, today) {
  const steps = [];
  const problems = [];
  const labels = new Map(); // the keys this message creates, with their labels
  const touched = new Set(); // lineages they revise
  const named = new Map(kb.aliases().map((a) => [fold(a.form), a.key])); // folded form -> key, with the ones this message adds
  const keyOf = (key) => canonicalKey(key, kb, named);
  const missing = (key) => !kb.node(key) && !labels.has(key);
  const { weeks } = kb.calendar();

  for (const op of ops) {
    const problem = (code, details = {}) => problems.push({ code, line: op.line, ...details });

    if (op.verb === 'add') {
      const key = keyOf(op.target.key);
      const fields = { certainty: 'confirmed', ...op.fields, kind: kindOf(op.fields) };
      // The last parts of what was written name the new keys; an alias may have replaced the first.
      const parts = key.split('/');
      const written = (op.target.name ?? op.target.key).split('/');
      const created = [];
      for (let n = 1; n <= parts.length; n++) {
        const k = parts.slice(0, n).join('/');
        if (!missing(k)) continue;
        const label = labelFor(k, { typed: written.at(n - 1 - parts.length), parent: labels.get(parts.slice(0, n - 1).join('/')) ?? kb.node(parts.slice(0, n - 1).join('/'))?.label });
        labels.set(k, label);
        created.push({ key: k, label });
      }
      // "Fizica tema 1" is a name of its own, and "fizica/tema 1" would be under the one that is there.
      const [first] = parts;
      const near = created.some((x) => x.key === first) ? first.split('-').slice(0, -1).map((_, n, words) => words.slice(0, words.length - n).join('-')).find((k) => kb.node(k)) : undefined;
      steps.push({ verb: 'add', key, label: labels.get(key) ?? kb.node(key).label, created, after: fields, similar: kb.heads({ keys: [key] }), ...(near && { near }) });
      continue;
    }

    if (op.verb === 'alias' || op.verb === 'link') {
      const key = keyOf(op.target.key);
      if (missing(key)) {
        problem('unknown-node', { key });
        continue;
      }
      let to = op.to;
      const before = problems.length;
      if (op.verb === 'link') {
        to = to.map(keyOf);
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
        problem('unknown-entry', { lineage: op.target.lineage, isGone: !!before });
        continue;
      }
    } else {
      const key = keyOf(op.target.key);
      const found = kb.heads({ keys: [key] });
      if (found.length !== 1) {
        const [subject] = key.split('/');
        const isKnown = kb.heads().some((e) => e.key.split('/')[0] === subject);
        const isPart = kb.heads().some((e) => e.key.startsWith(`${key}/`));
        problem(found.length ? 'ambiguous-entry' : 'no-entry', { key, entries: found, isPart, gone: kb.retired(key).at(-1)?.lineage, ...(isKnown && { subject }) });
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
    // A cancelled entry stays cancelled when only its text is corrected; a new time puts it back.
    const status = { cancel: 'cancelled', retire: 'retired' }[op.verb] ?? (op.fields.when ? 'active' : before.status);
    const isBack = before.status === 'cancelled' && status === 'active'; // and its note said why it was cancelled
    // The last day would hide the change, when it has passed or when a new time can be after it.
    const isNew = (s) => !before.when?.some((t) => formatSlot(t) === formatSlot(s));
    const lastOf = (s) => s.dateTo ?? s.date ?? weekDates(s.weekTo, weeks)?.to;
    const isLater = (s) => (lastOf(s) ? lastOf(s) > before.until : s.type !== 'weekly'); // a week without dates can be any
    const isHidden = (before.until < today && op.verb !== 'cancel' && op.verb !== 'retire') || op.fields.when?.some((s) => isNew(s) && isLater(s));
    const after = Object.fromEntries(Object.entries({ ...fieldsOf(before), ...(isBack && { note: null }), ...(isHidden && { until: null }), ...op.fields }).filter(([, value]) => value !== null));
    if (!after.when && !after.text && !after.urls) {
      problem('nothing-left', { lineage: before.lineage });
      continue;
    }
    steps.push({ verb: op.verb, key: before.key, before, after, status });
  }
  return { steps, problems };
}

/** The entries whose dates move from one calendar to the next. The first one gives them dates and moves none. */
export function movedBy(before, next, entries) {
  const days = (n, { weeks }) => JSON.stringify(weekDates(n, weeks));
  const moves = (s) => s.type === 'week' && [s.weekFrom, s.weekTo].some((n) => days(n, before) !== days(n, next));
  return before.weeks.length ? entries.filter((e) => e.when?.some(moves)) : [];
}

/** What new numbered weeks would do, with the entries whose dates move with them. */
function planCalendar(next, kb) {
  const before = kb.calendar();
  return { steps: [{ verb: 'weeks', before, after: next, moved: movedBy(before, next, kb.heads()) }], problems: [] };
}

/** Write a plan inside a batch. */
function write(tx, steps) {
  for (const s of steps) {
    if (s.verb === 'weeks') tx.setCalendar(s.after);
    else if (s.verb === 'add') {
      for (const { key, label } of s.created) tx.ensureNode({ key, kind: key.includes('/') ? 'topic' : 'subject', label });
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
 * @param {{ isAdmin: (id: string) => boolean, today: () => string, now?: () => number, accountOf?: (id: string) => string }} opts
 *   `isAdmin` is asked again here, at both steps: the author may lose the role between them. `accountOf` gives
 *   the one id of a person who can have two, or '' when it is not known.
 */
export function createEditor(kb, { isAdmin, today, now = () => Date.now(), accountOf = () => '' }) {
  // chat + author -> { who, source, isDrafted, said, plan, steps, shown, expires }, or { who, said, expires } after a question
  const pending = new Map();
  const slot = ({ by, chatId }) => [chatId, by].map((id) => accountOf(id) || id).join('|');

  /** What was shown to this person and not answered. Their account can become known between the preview and `yes`. */
  const theirs = (who) => [...pending].filter(([key, kept]) => [key, slot(kept.who)].includes(slot(who)));

  function take(who) {
    const found = theirs(who);
    for (const [key] of found) pending.delete(key);
    return found.at(-1)?.[1];
  }

  /** What waits for an answer of this person: a change with its `steps`, or a question about one, without them. */
  const waiting = (who) => theirs(who).map(([, kept]) => kept).filter((kept) => kept.expires >= now()).at(-1);

  /**
   * Keep what `plan` gives for its author to confirm. A new message takes the place of the one that was
   * waiting, also when it has errors, so that `yes` never saves something older than the last answer.
   */
  function keep(who, source, plan, more) {
    const before = take(who);
    const replaces = !!before?.steps && before.expires >= now() && before.source !== source;
    const { steps, problems } = plan();
    if (problems.length) return { problems, replaces };
    pending.set(slot(who), { ...more, who, source, plan, steps, shown: JSON.stringify(steps), expires: now() + CONFIRM_MS });
    return { steps, replaces };
  }

  /** Remember the message that Jarvis has asked something about, so that the answer can complete it. @param {{ text: string, shown: string }[]} said */
  const ask = (who, said, expires = now() + CONFIRM_MS) => pending.set(slot(who), { who, said, expires });

  /**
   * Plan a message of statements. `isDrafted`: they were made from plain words, so their author has not seen them.
   * `said`: those words, with what Jarvis made of them, so that a correction can follow.
   */
  function propose(who, source, { isDrafted = false, said } = {}) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    return keep(who, source, () => {
      const { ops, errors } = parseStatements(source, { today: today() });
      if (errors.length) return { problems: errors };
      const { steps, problems } = planOps(ops, kb, today());
      return { steps, problems: problems.length || steps.length ? problems : [{ code: 'empty' }] };
    }, { isDrafted, said });
  }

  /** Plan new numbered weeks; `source` is the command that gave them. @param {import('./types.js').Calendar} calendar */
  function proposeCalendar(who, calendar, source) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    return keep(who, source, () => planCalendar(calendar, kb));
  }

  /** Write what the author was shown. */
  function confirm(who) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    const kept = take(who);
    if (!kept?.plan || kept.expires < now()) return { problems: [{ code: kept?.plan ? 'expired' : 'nothing-pending' }] };
    const { steps } = kept.plan();
    if (JSON.stringify(steps) !== kept.shown) return { problems: [{ code: 'changed-meanwhile' }] };
    kb.batch({ ...who, source: kept.source }, (tx) => write(tx, steps));
    return { steps };
  }

  /** Forget what the author was shown. @returns {{ source?: string, isDrafted?: boolean, said?: { text: string, shown: string }[] } | undefined} */
  const drop = take;

  /** Revert the last confirmed message, whoever sent it. */
  function undo(who) {
    if (!isAdmin(who.by)) return { problems: [{ code: 'not-admin' }] };
    const undone = kb.undo(who);
    return undone ? { undone } : { problems: [{ code: 'nothing-to-undo' }] };
  }

  return { propose, proposeCalendar, ask, confirm, drop, waiting, undo };
}
