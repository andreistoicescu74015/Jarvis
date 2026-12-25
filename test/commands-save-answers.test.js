// What an admin writes after a change in plain words was shown, or after Jarvis has asked something about one. The
// language model is an invented one, which gives the answers it is told to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { toPlain } from '../src/core/format.js';
import { createRegistry } from '../src/core/registry.js';
import { createStore } from '../src/store/index.js';

const NOTHING = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] };
const add = (target, fields) => ({ changes: [{ ...NOTHING, verb: 'add', target, ...fields }], questions: [] });
const asks = (...questions) => ({ changes: [], questions });

/** A bot whose model gives `drafts` one after the other, and remembers what it was asked. */
async function setup(t, ...drafts) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const store = createStore();
  t.after(() => store.close());
  const prompts = [];
  const systems = [];
  const ask = async ({ system, prompt }) => {
    systems.push(system);
    prompts.push(prompt);
    return drafts.shift();
  };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ask });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text: `jarvis ${text}`, sender, level: 'private', chatId: sender })) ?? '');
  await say('help');
  return { store, say, prompts, systems };
}

const VISIT = add('Customer visit', { text: 'In Room 2.' });
const FIXED = add('Customer visit', { text: 'In Room 3.' });

test('answers: a few words after a question of Jarvis complete the message it was about', async (t) => {
  for (const answer of ['the Atlas one', 'atlas', 'at 10', 'joi', 'no, the Atlas one', 'yes', 'ok', 'all of them', 'move the Atlas one', 'save the Atlas one']) {
    await t.test(answer, async (t) => {
      const { store, say, prompts } = await setup(t, asks('Which meeting?'), VISIT);
      assert.match(await say('save the meeting is in Room 2'), /^I need to know this first:\n- Which meeting\?\n/);
      assert.match(await say(answer), /^(?:New|Nou): Customer visit\n/);
      assert.equal(prompts[1], `the meeting is in Room 2\n[Your answer: Which meeting?]\n${answer.replace(/^save /, '')}`);
      assert.equal(store.kb.heads().length, 0); // it is only shown
      assert.match(await say('yes'), /^(?:Saved\. I added|Salvat\. Am adăugat) Customer visit\./);
    });
  }
});

test('answers: anything else is no answer, and the question still waits', async (t) => {
  const { say, prompts } = await setup(t, asks('Which meeting?'), VISIT);
  await say('save the meeting is in Room 2');
  for (const text of ['when is the exam?', 'when is the exam', 'la ce oră e examenul', 'what is on tomorrow', 'thanks', 'who is the admin?', 'help', 'list', 'remind me tomorrow', 'tell the group']) await say(text);
  assert.equal(prompts.length, 1);
  assert.match(await say('the Atlas one'), /^New: Customer visit\n/);
});

test('answers: words that the model makes nothing of are a question like any other', async (t) => {
  const { say, prompts } = await setup(t, asks('Which meeting?'), asks(), VISIT);
  await say('save the meeting is in Room 2');
  assert.equal(await say('canteen'), 'Nothing is saved about "canteen".');
  assert.match(await say('the Atlas one'), /^New: Customer visit\n/);
  assert.equal(prompts[2], 'the meeting is in Room 2\n[Your answer: Which meeting?]\nthe Atlas one');
});

test('answers: when the model does not answer, the question still waits', async (t) => {
  const { say, prompts } = await setup(t, asks('Which meeting?'), undefined, undefined, VISIT);
  await say('save the meeting is in Room 2');
  for (const text of ['the Atlas one', 'save the Atlas one']) assert.match(await say(text), /^GitHub Copilot, [^\n]+ does not answer now, so nothing was saved\. Try again later, /);
  assert.match(await say('the Atlas one'), /^New: Customer visit\n/);
  assert.equal(prompts[3], 'the meeting is in Room 2\n[Your answer: Which meeting?]\nthe Atlas one');
});

test('answers: one with "save" before it gets a reply also when the model makes nothing of it, and the question still waits', async (t) => {
  for (const [text, said] of [['save the Atlas one', /^I found no change in your message, so nothing was saved\. /], ['save cea de la Atlas', /^Nu am găsit nicio schimbare în mesajul tău, așa că nu am salvat nimic\. /]]) {
    await t.test(text, async (t) => {
      const { say } = await setup(t, asks('Which meeting?'), asks(), VISIT);
      await say('save the meeting is in Room 2');
      assert.match(await say(text), said);
      assert.match(await say('atlas'), /^(?:New|Nou): Customer visit\n/);
    });
  }
});

test('answers: "no" alone drops the question, and so do words that give up', async (t) => {
  for (const text of ['no', 'never mind', 'forget it', 'renunță', 'las-o']) {
    await t.test(text, async (t) => {
      const { say, prompts } = await setup(t, asks('Which meeting?'));
      await say('save the meeting is in Room 2');
      assert.match(await say(text), /^(?:Dropped\. Nothing was saved\.|Am renunțat\. Nu am salvat nimic\.)$/);
      assert.match(await say('yes'), /^(?:You have nothing to confirm here|Nu ai nimic de confirmat aici)\./);
      assert.equal(prompts.length, 1);
    });
  }
  // These can be the answer, or begin a message about something else.
  for (const text of ['cancel', 'anulează', 'nu, anulează', 'e greșit', 'never mind the room']) {
    await t.test(text, async (t) => {
      const { say, prompts } = await setup(t, asks('Is it moved or cancelled?'), VISIT);
      await say('save the meeting is not in Room 2');
      await say(text);
      assert.equal(prompts.length, 2);
    });
  }
});

test('corrections: what is wrong can be said after no, after yes, or alone', async (t) => {
  for (const text of ['no, in Room 3', 'nu, în Room 3', 'yes, but in Room 3', 'move it to Room 3', 'it is wrong, it is in Room 3', 'save no, in Room 3', 'no, it is confirmed', 'nu, e sigur']) {
    await t.test(text, async (t) => {
      const { store, say, prompts, systems } = await setup(t, VISIT, FIXED);
      assert.match(await say('save a customer visit in Room 2'), /\n\nNothing is saved yet\. Send jarvis yes to save it \(within 15 minutes\), or jarvis no and what is wrong\.$/);
      assert.match(await say(text), /^(?:New|Nou): Customer visit\nText: In Room 3\.\n/);
      assert.equal(prompts[1], `a customer visit in Room 2\n[Your answer: add Customer visit\ntext: In Room 2.]\n${text.replace(/^save /, '')}`);
      assert.doesNotMatch(systems[0], /in parts/); // what is asked about one message is what the recorded answers were given to
      assert.match(systems[1], /The message comes in parts\./);
      assert.equal(store.kb.heads().length, 0);
      await say('yes');
      assert.deepEqual(store.kb.heads().map((e) => e.text), ['In Room 3.']); // and not the first one
    });
  }
});

test('corrections: one can follow another', async (t) => {
  const { say, prompts } = await setup(t, VISIT, asks('Which day?'), FIXED);
  await say('save a customer visit in Room 2');
  assert.match(await say('no, on another day'), /^I need to know this first:\n- Which day\?\n\nNothing is saved\. Answer me, /);
  assert.match(await say('Friday'), /^New: Customer visit\nText: In Room 3\.\n/);
  assert.equal(prompts[2], 'a customer visit in Room 2\n[Your answer: add Customer visit\ntext: In Room 2.]\nno, on another day\n[Your answer: Which day?]\nFriday');
});

test('corrections: a refusal drops the change, and an agreement saves nothing without the word for it', async (t) => {
  for (const text of ['no', 'nu', 'no, thanks', 'nu, mersi', 'cancel', 'forget it', 'renunță', 'e greșit', 'nu e bine', 'it is wrong']) {
    await t.test(text, async (t) => {
      const { say, prompts } = await setup(t, VISIT);
      await say('save a customer visit in Room 2');
      const reply = await say(text);
      assert.match(reply, /^(?:Dropped\. Nothing was saved\. To correct it, change|Am renunțat\. Nu am salvat nimic\. Ca să corectezi, schimbă)/);
      assert.ok(reply.endsWith('\njarvis save\nadd Customer visit\ntext: In Room 2.'), reply);
      assert.match(await say('yes'), /^(?:You have nothing|Nu ai nimic)/);
      assert.equal(prompts.length, 1);
    });
  }
  for (const text of ['correct', 'corect', 'așa e', 'save it', 'save', 'salvează', 'looks good', 'thanks']) {
    await t.test(text, async (t) => {
      const { store, say, prompts } = await setup(t, VISIT);
      await say('save a customer visit in Room 2');
      const reply = await say(text);
      if (text !== 'save') assert.match(reply, /^(?:Your change to Customer visit is not saved yet: send jarvis yes, or jarvis no and what is wrong\.|Schimbarea ta la Customer visit nu e salvată încă: trimite jarvis da sau jarvis nu și ce e greșit\.)$/);
      assert.equal(prompts.length, 1);
      assert.match(await say('yes'), /^(?:Saved|Salvat)\. /);
      assert.equal(store.kb.heads().length, 1); // it still waited
    });
  }
});

test('corrections: words that only agree after "yes" save the change, and any other correct it', async (t) => {
  for (const text of ['yes, save it', 'da, salveaz-o', 'da, confirm', 'yes, go ahead']) {
    await t.test(text, async (t) => {
      const { say, prompts } = await setup(t, VISIT);
      await say('save a customer visit in Room 2');
      assert.match(await say(text), /^(?:Saved|Salvat)\. /);
      assert.equal(prompts.length, 1);
    });
  }
  for (const text of ['yes, correct it', 'da, fără sală', 'da, la nouă']) {
    await t.test(text, async (t) => {
      const { store, say, prompts } = await setup(t, VISIT, FIXED);
      await say('save a customer visit in Room 2');
      assert.match(await say(text), /^(?:New|Nou): Customer visit\nText: In Room 3\./);
      assert.deepEqual([prompts.length, store.kb.heads().length], [2, 0]);
    });
  }
});

test('corrections: a question while a change waits is answered, and the change is recalled', async (t) => {
  const { say, prompts } = await setup(t, VISIT);
  await say('save a customer visit in Room 2');
  assert.equal(await say('what deadlines are there?'), 'Nothing is saved yet.\n\nYour change to Customer visit is not saved yet: send jarvis yes, or jarvis no and what is wrong.');
  assert.match(await say('no idea when the exam is?'), /\n\nYour change to Customer visit is not saved yet: /);
  assert.equal(prompts.length, 1);
});

test('corrections: one that is not understood, or not read, drops the change and gives its lines', async (t) => {
  const LINES = 'To correct it, change what is wrong in these lines and send them:\njarvis save\nadd Customer visit\ntext: In Room 2.';
  for (const [draft, said] of [[asks(), 'I did not understand what to correct, so I dropped the change. Nothing was saved.'], [undefined, 'GitHub Copilot, which reads plain words for me, does not answer now, so I dropped the change. Nothing was saved.']]) {
    await t.test(said, async (t) => {
      const { say } = await setup(t, VISIT, draft);
      await say('save a customer visit in Room 2');
      assert.equal((await say('no, that one')).replace(' To correct', '\nTo correct'), `${said}\n${LINES}`);
      assert.match(await say('yes'), /^You have nothing to confirm here\./);
    });
  }
});

test('corrections: one that comes when no change waits any more is told so, and not that it is not understood', async (t) => {
  for (const { first, no, yes, down, dropped, expired, none } of [
    {
      first: 'save a customer visit in Room 2', no: 'no, at 10:00', yes: 'yes, but at 10:00',
      down: 'GitHub Copilot, which reads plain words for me, does not answer now, so I dropped the change. Nothing was saved.\nTo correct it, change what is wrong in these lines and send them:\njarvis save\nadd Customer visit\ntext: In Room 2.',
      dropped: 'Dropped. Nothing was saved. To correct it, change what is wrong in these lines and send them:\njarvis save\nadd Customer visit\ntext: In Room 2.',
      expired: 'The 15 minutes have passed, so nothing was saved. Send the change again.',
      none: /^You have nothing to confirm here\. A change waits for 15 minutes, /,
    },
    {
      first: 'save vizita clientului în sala 2', no: 'nu, la 10:00', yes: 'da, dar la 10:00',
      down: 'GitHub Copilot, care citește pentru mine cuvintele obișnuite, nu răspunde acum, așa că am renunțat la schimbare. Nu am salvat nimic.\nCa să corectezi, schimbă ce e greșit în rândurile acestea și trimite-le:\njarvis save\nadd Customer visit\ntext: In Room 2.',
      dropped: 'Am renunțat. Nu am salvat nimic. Ca să corectezi, schimbă ce e greșit în rândurile acestea și trimite-le:\njarvis save\nadd Customer visit\ntext: In Room 2.',
      expired: 'Au trecut cele 15 minute, așa că nu am salvat nimic. Trimite schimbarea din nou.',
      none: /^Nu ai nimic de confirmat aici\. O schimbare așteaptă 15 minute, /,
    },
  ]) {
    await t.test(no, async (t) => {
      const { store, say, prompts } = await setup(t, VISIT, undefined, VISIT, VISIT);
      const wait = (minutes) => t.mock.timers.setTime(Date.now() + minutes * 60_000);
      await say(first);
      assert.equal(await say(no), down);
      assert.match(await say(no), none); // sent again, as after any failure
      await say(first);
      wait(16);
      assert.equal(await say(no), dropped);
      assert.match(await say(no), none);
      assert.match(await say(yes), none);
      await say(first);
      wait(16);
      assert.equal(await say(yes), expired);
      assert.deepEqual([prompts.length, store.kb.heads().length], [4, 0]);
    });
  }
});

test('corrections: a change in the fixed form is corrected by its author, who has the lines', async (t) => {
  const { say, prompts } = await setup(t);
  await say('save\nadd atlas/meeting\nwhen: 14.01 10:00');
  assert.equal(await say('no, at 11'), 'Dropped. Nothing was saved. To correct it, copy your message, change what is wrong and send it again.');
  await say('save\nadd atlas/meeting\nwhen: 14.01 10:00');
  assert.match(await say('yes, but at 11'), /^Nothing is saved yet, because I do not understand what you wrote after yes\. /);
  assert.equal(prompts.length, 0);
});

test('answers: after 15 minutes, or in another chat, there is nothing to answer', async (t) => {
  const { say, prompts } = await setup(t, asks('Which meeting?'));
  await say('save the meeting is in Room 2');
  t.mock.timers.setTime(new Date('2026-12-22T12:16').getTime());
  assert.equal(await say('the Atlas one'), 'Nothing is saved yet.');
  assert.equal(prompts.length, 1);
});

test('answers: words that are no answer, or that nobody read, do not make the question wait for longer', async (t) => {
  for (const draft of [asks(), undefined]) {
    await t.test(draft ? 'no answer' : 'not read', async (t) => {
      const { say, prompts } = await setup(t, asks('Which meeting?'), draft);
      await say('save the meeting is in Room 2');
      t.mock.timers.setTime(new Date('2026-12-22T12:14').getTime());
      await say('canteen');
      t.mock.timers.setTime(new Date('2026-12-22T12:16').getTime());
      assert.equal(await say('the Atlas one'), 'Nothing is saved yet.');
      assert.equal(prompts.length, 2);
    });
  }
});

test('corrections: what an entry says already goes to nobody, also when the change is shown with it', async (t) => {
  const more = { changes: [{ ...NOTHING, verb: 'update', target: '#1', text: 'Keep your badge.', groups: ['206'], urls: [{ label: 'Badge', url: 'https://example.org/badge' }] }], questions: [] };
  const { store, say, prompts, systems } = await setup(t, more, more);
  await say('save\nadd Safety/training\nwhere: Room 7\nfor: 205\ntext: Contact: Maria, 0712 345 678.\nurl: Map = https://example.org/map');
  await say('yes');
  assert.match(await say('save Safety training, also: keep your badge'), /\nText: Contact: Maria, 0712 345 678\.\n +Keep your badge\. \(was: /); // its author sees all of it
  assert.match(await say('no, for group 206 too'), /\nText: Contact: Maria, 0712 345 678\.\n +Keep your badge\. \(was: /);
  assert.equal(prompts[1], 'Safety training, also: keep your badge\n[Your answer: update #1\nfor: 206\ntext: Keep your badge.\nurl: Badge = https://example.org/badge]\nno, for group 206 too');
  for (const secret of ['Maria', '0712', 'Room 7', 'example.org/map', '205']) assert.ok(![...prompts, ...systems].join('\n').includes(secret), secret);
  await say('yes');
  assert.deepEqual(store.kb.heads().map(({ text, groups }) => ({ text, groups })), [{ text: 'Contact: Maria, 0712 345 678.\nKeep your badge.', groups: ['205', '206'] }]);
});
