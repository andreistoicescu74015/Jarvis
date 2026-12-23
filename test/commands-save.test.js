import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';
import { toPlain } from '../src/core/format.js';

function setup(opts = {}) {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ...opts });
  const say = async (text, sender = 'boss', over = {}) => toPlain(await handle({ text, sender, level: 'private', chatId: sender, ...over }));
  return { store, say };
}

test('save: preview, confirmation, question, undo', async () => {
  const { store, say } = setup();
  assert.match(await say('JARVIS Save!\nadd atlas/invoice\nkind: deadline\ntext: Sent by email.'), /1\. Add to Atlas: invoice[\s\S]*jarvis yes/);
  assert.doesNotMatch(await say('jarvis atlas invoice', 'guest'), /email/);
  assert.match(await say('jarvis Yes!'), /^Saved: Atlas: invoice added\.\njarvis undo takes it back\.$/);
  assert.match(await say('jarvis where is the atlas invoice?', 'guest'), /Sent by email/);
  assert.match(await say('jarvis undo'), /Took back the last save:\nadd atlas\/invoice/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('save: what was saved is told with its time, and with the place when that is new', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const { store, say } = setup();
  for (const [statement, said] of [
    ['add physics/exam\nwhen: 25.01 10:00-12:00\nwhere: Room 2', 'added, Monday, 25 January 2027, 10:00-12:00, Room 2'],
    ['move #1\nwhere: Room 7', 'moved, Monday, 25 January 2027, 10:00-12:00, Room 7'],
    ['update #1\ntext: Bring a pen.', 'updated, Monday, 25 January 2027, 10:00-12:00'],
    ['retire #1', 'retired'],
  ]) {
    await say(`jarvis save\n${statement}`);
    assert.equal((await say('jarvis yes')).split('\n')[0], `Saved: Physics: exam ${said}.`);
  }
  store.close();
});

test('save: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('@jarvis save\nadd atlas/invoice\ntext: unu\n doi'), /text: unu\n {3}doi/);
  store.close();
});

test('save: problems name the line, and no drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis save\nadd atlas/invoice\nloc: x\ntext: y'), /Nothing was saved\n- line 2: there is no field loc/);
  assert.match(await say('jarvis save\nadd atlas/invoice\ntext: y\n\nBring a pen.'), /\n- line 4: Bring is not a statement\. Start with [^.]+\. If the line belongs to the text above it, remove the empty line between them\.$/);
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here.');
  await say('jarvis save\nadd atlas/invoice\ntext: y');
  assert.match(await say('jarvis no'), /Dropped/);
  assert.match(await say('jarvis no'), /You have nothing to confirm/);
  assert.match(await say('jarvis save'), /jarvis help save/);
  assert.match(await say('jarvis help save'), /The other admins can see who changed what\.$/);
  store.close();
});

test('save: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis save\nadd atlas/invoice\ntext: x', 'jarvis list', 'jarvis undo', 'jarvis yes', 'jarvis no']) {
    assert.match(await say(text, 'guest'), /Not allowed: admins only/, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('list: entries with their numbers, one subject, one history', async () => {
  const { store, say } = setup({ resolveUser: (id) => (id === 'boss' ? '40700000001@s.whatsapp.net' : id) });
  assert.match(await say('jarvis list'), /Nothing is saved yet/);
  await say('jarvis save\nadd atlas/invoice\ntext: prima\n\nadd orion/report\ntext: a doua\nuntil: 22.01.2027');
  await say('jarvis yes');
  await say('jarvis save\nfix #1\ntext: corect');
  await say('jarvis yes');
  assert.match(await say('jarvis list'), /Saved \(2\)\n- #2 orion\/report info, until 22 January( 2027)?: a doua\n- #1 atlas\/invoice info: corect/);
  assert.doesNotMatch(await say('jarvis list atlas'), /orion/);
  assert.match(await say('jarvis list #1'), /History of #1 atlas\/invoice\n- added on .+ by \+40700000001: kind: info; text: prima\n- fixed on .+ by \+40700000001: text: corect$/);
  assert.match(await say('jarvis list #1', 'boss', { level: 'group', chatId: 'g@g.us' }), /\n- added on \d+ \w+: kind: info; text: prima\n- fixed on \d+ \w+: text: corect$/); // a group does not see who
  assert.match(await say('jarvis list 9'), /There is no #9/);
  assert.equal(await say('jarvis list deadlines'), 'There is nothing under deadlines. To ask about it, leave out list: jarvis deadlines.');
  await say('jarvis save\nalias atlas\nto: new office');
  await say('jarvis yes');
  assert.match(await say('jarvis list new-office'), /#1 atlas\/invoice/);
  store.close();
});

test('list: a version that is gone can be typed again from the history', async () => {
  const { store, say } = setup();
  const first = `kind: deadline
when: fri 20.03.2026 14:00-16:00 (101, 102/1)
when: mon 23.03.2026 - wed 25.03.2026
when: week 13
when: tbd
where: Room 2
for: 101, 102/1
certainty: tentative
until: mon 25.01.2027
points: 2.5
text: Bring a pen.
   The door is open.
note: The first one.
url: Form = https://example.org/f
url: https://example.org`;
  await say(`jarvis save\nadd atlas/exam\n${first}`);
  await say('jarvis yes');
  await say('jarvis save\nretire #1');
  await say('jarvis yes');
  const [, shown] = /\n- added on [^:]+: ([\s\S]+)\n- retired on [^:]+: removed$/.exec(await say('jarvis list #1', 'boss', { level: 'group' }));
  assert.equal(shown.replaceAll('; ', '\n'), first);
  store.close();
});

test('list: the history says whether an entry was cancelled or removed before it came back', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/invoice\ntext: x');
  await say('jarvis yes');
  for (const [verb, back] of [['retire', 'it is back'], ['cancel', 'no longer cancelled']]) {
    await say(`jarvis save\n${verb} #1`);
    await say('jarvis yes');
    await say('jarvis undo');
    assert.ok((await say('jarvis list #1')).endsWith(`: ${back}`), verb);
  }
  store.close();
});

test('list: a long list shows the newest', async () => {
  const { store, say } = setup();
  await say(`jarvis save\n${Array.from({ length: 25 }, (_, n) => `add s${n}/info\ntext: t${n}`).join('\n\n')}`);
  assert.match(await say('jarvis yes'), /^Saved 25 changes:\n- S0: info added\n[\s\S]*and 20 more/);
  const out = await say('jarvis list');
  assert.match(out, /The newest 20\. For the others, ask for a subject with jarvis list <subject>: s0, s1, s10/);
  assert.match(out, /- #25 /);
  assert.doesNotMatch(out, /- #5 /);
  await say(`jarvis save\n${Array.from({ length: 25 }, (_, n) => `add atlas/task\ntext: t${n}`).join('\n\n')}`);
  await say('jarvis yes');
  const whole = (await say('jarvis list atlas')).split('\n'); // one subject is shown whole
  assert.deepEqual([whole.length, whole[0], whole.at(-1)], [26, 'Saved (25)', '- #26 atlas/task info: t0']);
  store.close();
});

test('weeks: numbered after a confirmation, shown, and taken back', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis weeks'), /^The weeks are not numbered/);
  const preview = await say('jarvis weeks 05.10.2026 14 21.12-03.01');
  assert.match(preview, /Number the weeks: week 1 starts on 5 October 2026, week 14 on 18 January 2027; breaks: 21 December 2026 - 3 January 2027\n\nSend jarvis yes/);
  assert.equal(store.kb.calendar().weeks.length, 0);
  assert.match(await say('jarvis yes'), /^Saved: the numbered weeks: week 1 starts on 5 October/);
  assert.match(await say('jarvis weeks'), /week 13 \(11-17 January/);

  await say('jarvis save\nadd atlas/review\nwhen: week 13-14\n\nadd atlas/visit\nwhen: week 12\nwhen: week 14\n\nadd atlas/plan\nwhen: week 12-13');
  await say('jarvis yes');
  const last = await say('jarvis weeks 05.10.2026 14 21.12-03.01 18.01-24.01'); // only week 14 moves
  assert.deepEqual(last.match(/#\d, [^:]+: \w+/g), ['#1, Atlas: review', '#2, Atlas: visit']);
  const moves = await say('jarvis weeks 22.02.2027 14'); // the entries of the old weeks move with them
  assert.match(moves, /these move with them:\n {3}#1, Atlas: review: weeks 13-14 \(17-30 May 2027\) \(was: weeks 13-14 \(11-24 January 2027\)\)/);
  await say('jarvis yes');
  assert.match(await say('jarvis undo'), /Took back the last save:\nweeks 22\.02\.2027 14/);
  assert.equal(store.kb.calendar().weeks[12].monday, '2027-01-11');
  assert.deepEqual(store.kb.calendar().breaks, [{ from: '2026-12-21', to: '2027-01-03' }]);
  store.close();
});

test('weeks: a break can have the dash of a phone, or be one day', async () => {
  const { store, say } = setup();
  for (const range of ['21.12-03.01', '21.12\u201303.01', '21.12\u201403.01']) assert.match(await say(`jarvis weeks 05.10.2026 14 ${range}`), /; breaks: 21 December 2026 - 3 January 2027\n/, range);
  assert.match(await say('jarvis weeks 05.10.2026 14 01.12'), /week 14 on 4 January 2027; breaks: 1 December 2026\n/); // the week keeps its number
  store.close();
});

test('weeks: every mistake is named', async () => {
  const { store, say } = setup();
  for (const [args, said] of Object.entries({
    '06.10.2026 14': /has to be a Monday/,
    '05.10.2026': /write how many weeks there are/,
    '05.10.2026 99': /from 1 to 60/,
    '31.02.2026 14': /do not understand the day 31\.02\.2026/,
    '05.10.2026 14 03.01.2027-21.12.2026': /Write a break as/,
    '05.10.2026 14 x': /Write a break as/,
    '05.10.2026 14 21.12-': /Write a break as/,
    '05.10.2026 14 21.12 - 03.01': /Write a break as/,
    '05.10.2026 14 24.12 24.12-03.01': /^Two breaks start on the same day\. Write them as one\. Example: /,
  })) assert.match(await say(`jarvis weeks ${args}`), said, args);
  assert.match(await say('jarvis yes'), /nothing to confirm/);
  store.close();
});

test('questions: a Romanian sentence that starts like a command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd files\nurl: Files = https://example.org/d');
  await say('jarvis yes');
  for (const who of ['guest', 'boss']) {
    assert.match(await say('jarvis ai linkul pentru files?', who), /^Files: https:\/\/example\.org\/d$/m, who);
    assert.match(await say('jarvis da-mi linkul pentru files', who), /^Files: https:\/\/example\.org\/d$/m, who);
  }
  assert.match(await say('jarvis help', 'guest'), /Ask me what you need to know/);
  assert.match(await say('jarvis nu stiu ce sa fac', 'guest'), /Nu am găsit nimic despre asta/);
  store.close();
});

test('questions: a sentence that starts with a short command is a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/review\nkind: deadline\nwhen: week 13\ntext: Bring the plan.');
  await say('jarvis yes');
  for (const who of ['guest', 'boss']) {
    for (const text of ['jarvis list of atlas deadlines', 'jarvis weeks until the atlas review?', 'jarvis no idea when the atlas review is', 'jarvis undo what in the atlas review']) {
      assert.match(await say(text, who), /Bring the plan/, `${who}: ${text}`);
    }
    // "unde" is one letter away from `undo`, and "lista" from `list`.
    assert.match(await say('jarvis unde e cheia de la depozit', who), /Nu am găsit nimic despre asta/, who);
    assert.match(await say('jarvis help me find the atlas review', who), /Bring the plan/, who);
  }
  assert.doesNotMatch(await say('jarvis lista cheilor', 'guest'), /jarvis list/); // not theirs to run
  assert.match(await say('jarvis lst'), /Did you mean jarvis list/);
  store.close();
});

test('questions: the answer is the same in every chat', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/invoice\ntext: By email.');
  await say('jarvis yes');
  assert.match(await say('jarvis atlas invoice', 'guest'), /By email/);
  assert.match(await say('jarvis atlas invoice', 'guest', { level: 'group', chatId: 'g@g.us' }), /By email/);
  store.close();
});

test('questions: with nothing saved, the bot says so', async () => {
  const { store, say } = setup();
  assert.equal(await say('jarvis when is the atlas review', 'guest'), 'Nothing is saved about review.');
  store.close();
});

test('questions: small talk is answered only when it calls the bot', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/invoice\ntext: By email.');
  assert.match(await say('jarvis da'), /Saved/); // the confirmation is accepted in Romanian too
  for (const text of ['how do I send the atlas invoice?', 'ok', 'da']) assert.equal(await say(text, 'guest'), '', text);
  assert.match(await say('Jarvis, how do I send the atlas invoice?', 'guest'), /By email/);
  assert.match(await say('jarvis who waters the plants', 'guest'), /I found nothing about that/);
  assert.match(await say('jarvis cine uda florile de la intrare', 'guest'), /Nu am găsit nimic despre asta/);
  store.close();
});

/** A model that gives `drafts` one after the other, and remembers what it was asked. */
function fakeModel(...drafts) {
  const asked = [];
  const ask = async (question) => {
    asked.push(question);
    return drafts.shift();
  };
  return { ask, asked };
}
const NOTHING = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], to: [] };

test('plain words: become statements, are shown with them, and wait for yes', async () => {
  const { ask, asked } = fakeModel({ changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'Sent by *email*, see a_b.' }], questions: ['By when?'] });
  const { store, say } = setup({ ask });
  const out = await say('jarvis save the atlas invoices are sent by email');
  assert.match(out, /^1\. Add to Atlas: invoice[\s\S]*jarvis yes[\s\S]*I am not sure about this:\n- By when\?/);
  assert.ok(out.endsWith('send them after jarvis save:\nadd atlas/invoice\ntext: Sent by *email*, see a_b.')); // can be copied as it is
  assert.equal(asked[0].prompt, 'the atlas invoices are sent by email');
  assert.equal(store.kb.heads().length, 0);
  await say('jarvis yes');
  assert.equal(store.kb.heads()[0].text, 'Sent by *email*, see a_b.');
  store.close();
});

test('plain words: `yes` never saves something older than the last answer', async () => {
  const first = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/meeting', text: 'on Friday' }], questions: [] };
  const { ask } = fakeModel(first, { changes: [], questions: ['Which meeting?'] }, first, { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/report', text: 'second' }], questions: [] });
  const { store, say } = setup({ ask });
  await say('jarvis save the meeting is on friday');
  await say('jarvis save no, it is on monday');
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here.');

  await say('jarvis save the meeting is on friday');
  assert.match(await say('jarvis save the report is second'), /The change you had not confirmed is dropped\./);
  assert.match(await say('jarvis yes'), /^Saved: Atlas: report added/); // and it says which one
  store.close();
});

test('plain words: a question, a failure or a change that is not possible saves nothing', async () => {
  const { ask } = fakeModel({ changes: [], questions: ['Which meeting?'] }, undefined, { changes: [], questions: [] }, { changes: [{ ...NOTHING, verb: 'retire', target: '#9' }], questions: [] });
  const { store, say } = setup({ ask });
  assert.match(await say('jarvis save the meeting moves'), /^I am not sure about this:\n- Which meeting\?\nSend it again with the answer\. Nothing was saved\.$/);
  assert.match(await say('jarvis save the meeting moves'), /^I cannot reach GitHub Copilot now/);
  assert.match(await say('jarvis save hello there'), /I could not turn that into a change/);
  assert.match(await say('jarvis save drop the meeting'), /There is no #9|there is no #9/);
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here.');
  store.close();
});

test('plain words: a change that could mean another entry is shown with the question', async () => {
  const { ask } = fakeModel({ changes: [{ ...NOTHING, verb: 'update', target: '#2', where: 'Sala 4' }], questions: [] });
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00\n\nadd Nova/Ședință\nwhen: every wed 10:00');
  await say('jarvis yes');
  assert.match(await say('jarvis save ședința e în sala 4'), /^1\. Update #2, Nova: Ședință[\s\S]*I am not sure about this:\n- There is also Atlas: meeting \(#1\)\. Did you mean Nova: Ședință \(#2\)\?/);
  store.close();
});

test('plain words: an answer that cannot be read is asked for once more', async () => {
  const bad = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', until: 'soon', text: 'x' }], questions: [] };
  const good = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'x' }], questions: [] };
  const { ask, asked } = fakeModel(bad, good, bad, bad, good);
  const { store, say } = setup({ ask });
  assert.match(await say('jarvis save the invoices'), /Add to Atlas: invoice/);
  assert.match(await say('jarvis save the invoices'), /I could not turn that into a change/);
  assert.equal(asked.length, 4);
  store.close();
});

test('plain words: what is saved while the model reads is neither overwritten nor overlooked', async () => {
  const elsewhere = ['boss', { chatId: 'other' }];
  const ask = async () => {
    await say('jarvis save\nupdate #1\ntext: Nu mai este nicio taxă.\n\nadd baschet/antrenament\nwhen: every tue 18:00', ...elsewhere);
    await say('jarvis yes', ...elsewhere);
    return { changes: [{ ...NOTHING, verb: 'update', target: '#1', text: 'Aduceți și mingi.' }], questions: [] };
  };
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd volei/antrenament\nwhen: every mon 18:00\ntext: Plata se face la recepție.');
  await say('jarvis yes');
  const preview = await say('jarvis save La antrenament aduceți și mingi.');
  assert.match(preview, /text: Nu mai este nicio taxă\.\n {3}Aduceți și mingi\. \(was: Nu mai este nicio taxă\.\)/);
  assert.match(preview, /There is also Baschet: antrenament \(#2\)\. Did you mean Volei: antrenament \(#1\)\?/);
  store.close();
});

test('plain words: statements, the other forms and people who are not admins never reach the model', async () => {
  const { ask, asked } = fakeModel();
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd atlas/invoice\ntext: x');
  for (const text of ['jarvis yes', 'jarvis list', 'jarvis weeks', 'jarvis undo', 'jarvis save cancel #7', 'jarvis when is the atlas meeting']) await say(text);
  assert.match(await say('jarvis save the meeting moves', 'guest'), /Not allowed: admins only/);
  assert.equal(asked.length, 0);
  store.close();
});

test('plain words: without a model, or with one that does not answer, the admin is told which it is', async () => {
  const off = setup();
  for (const text of ['the meeting moves', 'Good morning,\n\nThe lift works again.\n\nProgram: 9-17\n- floor 1\n- floor 2']) {
    assert.equal(await off.say(`jarvis save ${text}`), 'Plain words are not switched on here. Write it in the fixed form: jarvis help save shows how.');
  }
  off.store.close();
  const down = setup({ ask: async () => undefined });
  assert.match(await down.say('jarvis save the meeting moves'), /^I cannot reach GitHub Copilot now/);
  down.store.close();
});

test('plain words: without a model, a statement that is not written right is told what is wrong with it', async () => {
  const { ask, asked } = fakeModel();
  const on = setup({ ask });
  const off = setup();
  await off.say('jarvis save\nadd Atlas/Report 2\ntext: x');
  await off.say('jarvis yes');
  const wrong = {
    'add atlas/meeting when: every fri 10:00': 'put each field on its own line, under add atlas/meeting.',
    'move #1 when: 23.01': 'put each field on its own line, under move #1.',
    'cancel new office/move': 'there is no entry new-office/move; to find the right one, use jarvis list.', // which is all there is
    'cancel Atlas/Report 3': 'there is no entry atlas/report-3; to find the right one, use jarvis list atlas.',
    'delete #1': 'delete is not a statement. Start with add, update, move, fix, cancel, retire, link, alias.',
    'Atlas/Report 2\nwhen: 20.01': 'Atlas/Report is not a statement. Start with add, ',
    add: 'after add write what it is about, ',
  };
  for (const [text, said] of Object.entries(wrong)) {
    const reply = await off.say(`jarvis save ${text}`);
    assert.ok(reply.startsWith(`Plain words are not switched on here. Write it in the fixed form: jarvis help save shows how.\nNothing was saved\n- line 1: ${said}`), reply);
  }
  assert.match(await off.say('jarvis save retire Atlas/Report 2'), /^1\. Retire #1, Atlas: Report 2\n/);
  for (const text of [...Object.keys(wrong), 'retire Atlas/Report 2']) await on.say(`jarvis save ${text}`);
  assert.equal(asked.length, 8); // with a model, it reads all of them
  on.store.close();
  off.store.close();
});

test('save: the invisible characters of a copied answer are left out', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/exam\ntext: *\u200bImportant*\u200b: come at 9\nurl: Plan_\u200b2027 = https://example.org/p.pdf');
  await say('jarvis yes');
  const { text, urls } = store.kb.head(1);
  assert.deepEqual({ text, urls }, { text: '*Important*: come at 9', urls: [{ label: 'Plan_2027', url: 'https://example.org/p.pdf' }] });
  store.close();
});

test('save: a change sent back inside the block it was shown in', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis save\nTo correct it:\n```add atlas/invoice\ntext: x```'), /Add to Atlas: invoice/);
  store.close();
});

test('save: a change without `save` in front is not answered as a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/meeting\ntext: x');
  await say('jarvis yes');
  assert.match(await say('jarvis cancel atlas/meeting'), /^To change what is saved, start with jarvis save, such as jarvis save cancel atlas\/meeting\.$/);
  assert.match(await say('jarvis cancel atlas/meeting', 'guest'), /Atlas: meeting/); // for others it is a question
  store.close();
});
