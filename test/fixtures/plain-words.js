import { readFileSync } from 'node:fs';

/** Messages in people's own words, about invented things. Each change has the recorded answer of the language model. */
export const SETS = JSON.parse(readFileSync(new URL('plain-words.json', import.meta.url), 'utf8'));

const CHANGE = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] };
const SLOT = { date: null, date_to: null, week_from: null, week_to: null, weekday: null, start: null, end: null, groups: [] };

/** A recorded answer, which leaves out the fields without a value, the way the model gives it. */
export const whole = ({ changes = [], questions = [] }) => ({
  changes: changes.map((c) => ({ ...CHANGE, ...c, when: (c.when ?? []).map((s) => ({ ...SLOT, ...s })) })),
  questions,
});
