/**
 * Generated messages through the dispatcher, on a base with an entry of every shape: whatever somebody writes gets a
 * proper answer or none, and only the plain words of an admin reach the language model.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';

const BASE = [
  'weeks 05.10.2026 14 21.12.2026-03.01.2027',
  `save
add atlas/ședință
when: every fri 10:00-11:30
where: Room 2.10

add atlas/report-1
kind: deadline
when: 08.01.2027 17:00

add atlas/report-2
kind: deadline
when: 29.01.2027
certainty: tentative

add algebra/examen
when: week 14
for: 101, 102

add programare/laborator
when: every thu 12:00-14:00 (101)
when: every mon 12:00-14:00 (102)

add orion/trip
when: 28.12.2026 - 05.01.2027
note: Not on 1 January.

add birou nou/mutare
when: tbd

add it/support
text: Write to support@example.org. Closed on Monday.

add constructor/plata
points: 10
until: 22.01.2027
text: 300 lei.

add files
url: Shared files = https://example.org/files

alias algebra
to: matematica`,
  'save\ncancel atlas/report-1\nnote: Not needed.',
];

// Whole phrases and not only words: random words almost never make "weeks 14-15", and the errors are in such forms.
const TIMES = [
  'weeks 14-15', 'săptămânile 13 și 20', 'week 99', 'in week 0', 'every mondays', 'each friday', 'jois', 'vinerea', 'marți', 'next tuesday', 'last friday', 'weekendul viitor', 'this weekend',
  'pe 31', 'on the 30th', '31.02', '29 februarie', '25.01', '11.01-17.01', 'de la 8.10 până la 10.10', '3-5 feb', '28 dec - 3 jan', 'the week of 11 January', 'the last week of January', 'săptămâna viitoare',
  'luni, marți și joi', '11.01, 13.01 și 31.02', '11, 13 or 15 January', 'between monday and friday',
  'azi și mâine', 'yesterday', 'in 3 days', 'luna trecută', 'next month', 'end of the month', 'în ianuarie sau februarie', '10:00-12:00',
];
const NAMES = ['atlas', 'ședința', 'meeting', 'report 2', 'the second report', 'examenul', 'algebra', 'matematică', 'lab', 'trip', 'IT', 'it', 'biroul nou', 'files', '101', 'grupa 102', 'Room 2.10', 'constructor', '__proto__', 'valueOf', 'plata', 'canteen', 'colna'];
const WORDS = ['when is', 'când e', 'where is', 'unde', 'what is on', 'ce avem', 'who has', 'how much', 'cât costă', 'is anything cancelled', 'ce nu e confirmat', 'what is new', 'ce termene sunt', 'which week is it', 'orarul', 'until', 'până', 'by', 'after', 'după', 'and', 'și', 'for', 'la', '?', '.', ','];
const COMMANDS = ['save', 'save New:', 'save mută', 'save the', 'yes', 'da', 'no', 'nu', 'undo', 'list', 'list #1', 'help', 'ajutor', 'weeks', 'whoami', 'admin', 'status', 'mută', 'New:', 'save\nadd atlas/plan\nwhen:', 'move #1\nwhen:', 'update #2\ntext:'];

const phrase = fc.oneof(...[TIMES, NAMES, WORDS].map((list) => fc.constantFrom(...list)));
const message = fc
  .tuple(fc.option(fc.constantFrom(...COMMANDS), { nil: '', freq: 2 }), fc.array(phrase, { maxLength: 6 }))
  .map(([command, phrases]) => [command, ...phrases].filter(Boolean).join(' '));

const SLOT = { date: null, date_to: null, week_from: null, week_to: null, weekday: null, start: null, end: null, groups: [] };
const CHANGE = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] };
const DRAFTS = [
  { changes: [{ ...CHANGE, verb: 'add', target: 'yoga', when: [{ ...SLOT, type: 'weekly', weekday: 1, start: '18:00' }] }], questions: [] },
  { changes: [{ ...CHANGE, verb: 'move', target: '#1', when: [{ ...SLOT, type: 'at', date: '2027-01-28' }] }], questions: [] },
  { changes: [], questions: ['Which one?'] },
];

// The seed is fixed, unlike in the other property tests. This one goes through the commands, the changes and the answers, so
// with a new seed each time it could fail on a pull request that has nothing to do with what it found. To look for more,
// change the seed.
const RUNS = { numRuns: 300, seed: 20_261_222 };

test('dispatch: whatever is written gets a proper answer or none, and a guest never reaches the language model', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  await fc.assert(
    fc.asyncProperty(fc.constantFrom('guest', 'boss'), fc.constantFrom('', 'add zeta/kappa\nwhen: 20.01.2027', 'New: yoga', 'Which one moves?'), fc.array(message, { minLength: 1, maxLength: 4 }), async (sender, waits, messages) => {
      const store = createStore();
      // An error does not come out of the dispatcher: it is answered and logged, so the log is what shows it.
      const errors = [];
      const log = { debug() {}, info() {}, warn() {}, error: (what, { stack }) => errors.push(`${what}: ${stack}`) };
      let writer = 'boss';
      const ask = async ({ prompt }) => {
        assert.equal(writer, 'boss');
        return DRAFTS[prompt === 'New: yoga' ? 0 : prompt === 'Which one moves?' ? 2 : prompt.length % DRAFTS.length];
      };
      const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, log, ask });
      const say = (text) => handle({ text: `jarvis ${text}`, sender: writer, level: 'private', chatId: writer });
      for (const text of BASE) {
        await say(text);
        await say('yes');
      }
      assert.equal(store.kb.heads().length, 10);
      if (waits) await say(`save ${waits}`);
      writer = sender;
      for (const text of messages) {
        const reply = await say(text);
        assert.ok(reply === undefined || typeof reply === 'string', text);
        assert.doesNotMatch(reply ?? '', /undefined|NaN|\[object|native code/, text);
        assert.deepEqual(errors, [], text);
      }
      store.close();
    }),
    RUNS,
  );
});
