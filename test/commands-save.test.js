import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createStore } from '../src/store/index.js';
import { commands } from '../src/commands/index.js';
import { toPlain, toWhatsApp } from '../src/core/format.js';

function setup({ show = toPlain, ...opts } = {}) {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ...opts });
  const say = async (text, sender = 'boss', over = {}) => show(await handle({ text, sender, level: 'private', chatId: sender, ...over }));
  return { store, say };
}

/** A bot on 22 December 2026 that has saved `statements` for `boss`, who writes in one language. */
async function saved(t, statements, { lang = 'en', ...opts } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const { store, say } = setup(opts);
  t.after(() => store.close());
  await say(lang === 'ro' ? 'jarvis ajutor' : 'jarvis help');
  const save = async (text, sender) => {
    await say(`jarvis save\n${text}`, sender);
    return say('jarvis yes', sender);
  };
  for (const text of statements) assert.match(await save(text), /^(?:Saved|Salvat|Am salvat)/, text);
  return { store, say, save };
}

const NOT_YET = 'Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no if it is wrong.';
const NOT_YET_RO = 'Încă nu am salvat nimic. Trimite jarvis da ca să salvez (în cel mult 15 minute) sau jarvis nu dacă nu e bine.';

test('save: preview, confirmation, question, undo', async () => {
  const { store, say } = setup();
  assert.equal(await say('JARVIS Save!\nadd atlas/invoice\nkind: deadline\ntext: Sent by email.'), `New: Atlas: invoice\nKind: deadline\nText: Sent by email.\nAtlas is a new name: nothing else is saved under it.\n\n${NOT_YET}`);
  assert.doesNotMatch(await say('jarvis atlas invoice', 'guest'), /email/);
  assert.equal(await say('jarvis Yes!'), 'Saved. I added Atlas: invoice.\nI write to nobody about it. If a group has to know, ask me there: jarvis atlas invoice.\njarvis undo takes back the last save, whoever made it.');
  assert.match(await say('jarvis where is the atlas invoice?', 'guest'), /Sent by email/);
  assert.match(await say('jarvis undo'), /^Took back the last save:\n- Atlas: invoice \(#1\) is no longer saved, because it was new\n\nTo save it again, send:\njarvis save\nadd atlas\/invoice\n/);
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('save: a change is shown and told in the language of its author', async (t) => {
  const MEETING = 'add orion/meeting\nwhen: 13.01 14:00-15:00\nwhere: Room 5';
  const move = 'jarvis save\nmove orion/meeting\nwhen: 15.01 15:00-17:00';
  const en = await saved(t, [MEETING]);
  assert.equal(await en.say(move), `Move: Orion: meeting (#1)\nWhen: Friday, 15 January 2027, 15:00-17:00 (was: Wednesday, 13 January 2027, 14:00-15:00)\n\n${NOT_YET}`);
  assert.equal(await en.say('jarvis yes'), 'Saved. I moved Orion: meeting: Friday, 15 January 2027, 15:00-17:00, Room 5.\nI write to nobody about it. If a group has to know, ask me there: jarvis orion meeting.\njarvis undo takes back the last save, whoever made it.');

  const { store, say } = setup();
  await say('jarvis ajutor');
  await say(`jarvis save\n${MEETING}`);
  await say('jarvis da');
  assert.equal(await say(move), `Mutare: Orion: meeting (#1)\nCând: vineri, 15 ianuarie 2027, 15:00-17:00 (înainte: miercuri, 13 ianuarie 2027, 14:00-15:00)\n\n${NOT_YET_RO}`);
  assert.equal(await say('jarvis da'), 'Salvat. Am mutat Orion: meeting: vineri, 15 ianuarie 2027, 15:00-17:00, Room 5.\nNu scriu nimănui despre asta. Dacă un grup trebuie să știe, întreabă-mă acolo: jarvis orion meeting.\njarvis undo retrage ultima salvare, indiferent cine a făcut-o.');
  store.close();
});

test('save: on WhatsApp the names, the old values and what can be typed are marked', async (t) => {
  const { say } = await saved(t, ['add orion/meeting\nwhen: 13.01 14:00-15:00\nwhere: Room 5\ntext: Bring *all* plans.\n Come early.'], { show: toWhatsApp });
  const change = 'jarvis save\nmove #1\nwhen: 15.01 15:00-17:00';
  assert.equal(await say(change), 'Move: *Orion: meeting* (#1)\nWhen: Friday, 15 January 2027, 15:00-17:00 _(was: Wednesday, 13 January 2027, 14:00-15:00)_\n\nNothing is saved yet. Send `jarvis yes` to save it (within 15 minutes), or `jarvis no` if it is wrong.');
  assert.equal(await say('jarvis yes'), 'Saved. I moved *Orion: meeting*: Friday, 15 January 2027, 15:00-17:00, Room 5.\nI write to nobody about it. If a group has to know, ask me there: `jarvis orion meeting`.\n`jarvis undo` takes back the last save, whoever made it.');
  assert.equal(await say('jarvis undo'), `*Took back the last save:*\n- *Orion: meeting* is as before: Wednesday, 13 January 2027, 14:00-15:00, Room 5\n\nTo save it again, send:\n\`\`\`${change}\`\`\``);
  // The mark at the end of the old value would not work on another line.
  assert.match(await say('jarvis save\nupdate #1\ntext: Come at 3.'), /\nText: Come at 3\. _\(was: Bring \*\u200ball\*\u200b plans\. Come early\.\)_\n/);
});

test('save: what was saved is told with its time and its place, and of an update what is different now', async (t) => {
  const steps = [
    ['add physics/exam\nwhen: 25.01 10:00-12:00\nwhere: Room 2', 'I added Physics: exam: Monday, 25 January 2027, 10:00-12:00, Room 2.', 'Am adăugat Physics: exam: luni, 25 ianuarie 2027, 10:00-12:00, Room 2.'],
    ['move #1\nwhere: Room 7', 'I moved Physics: exam: Monday, 25 January 2027, 10:00-12:00, Room 7.', 'Am mutat Physics: exam: luni, 25 ianuarie 2027, 10:00-12:00, Room 7.'],
    ['move #1\nwhen: 26.01 10:00', 'I moved Physics: exam: Tuesday, 26 January 2027, 10:00, Room 7.', 'Am mutat Physics: exam: marți, 26 ianuarie 2027, ora 10:00, Room 7.'],
    ['update #1\ntext: Bring a pen.', 'I changed Physics: exam. Text: Bring a pen.', 'Am schimbat Physics: exam. Text: Bring a pen.'],
    ['update #1\ncertainty: tentative\nfor: 101, 102', 'I changed Physics: exam. For: groups 101, 102. State: not confirmed.', 'Am schimbat Physics: exam. Pentru: grupele 101, 102. Stare: neconfirmat.'],
    ['update #1\nwhen: 26.01 11:00\nnote: Not in Room 2.\nfor: -', 'I changed Physics: exam: Tuesday, 26 January 2027, 11:00. For: removed. Note: Not in Room 2.', 'Am schimbat Physics: exam: marți, 26 ianuarie 2027, ora 11:00. Pentru: s-a scos. Notă: Not in Room 2.'],
    ['fix #1\nwhere: Room 8', 'I corrected Physics: exam: Room 8.', 'Am corectat Physics: exam: Room 8.'],
    ['cancel #1', 'I cancelled Physics: exam: Tuesday, 26 January 2027, 11:00.', 'Am anulat Physics: exam: marți, 26 ianuarie 2027, ora 11:00.'],
    ['alias physics\nto: Science', 'Physics is now also called Science.', 'Physics se numește acum și Science.'],
    ['add algebra\ntext: x', 'I added Algebra.', 'Am adăugat Algebra.'],
    ['link physics\nto: algebra', 'Physics is now connected with Algebra.', 'Physics are acum legătură cu Algebra.'],
    ['retire #1', 'No answer shows Physics: exam (#1) any more.', 'Physics: exam (#1) nu mai apare în niciun răspuns.'],
  ];
  const en = await saved(t, []);
  for (const [statement, said] of steps) assert.equal((await en.save(statement)).split('\n')[0], `Saved. ${said}`);
  const { store, say } = setup();
  await say('jarvis ajutor');
  for (const [statement, , said] of steps) {
    await say(`jarvis save\n${statement}`);
    assert.equal((await say('jarvis da')).split('\n')[0], `Salvat. ${said}`);
  }
  store.close();
});

test('save: the fields have the names that readers know, in both languages', async (t) => {
  const { say, save } = await saved(t, []);
  const lines = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').slice(1).filter((line) => !/new name|nume nou/.test(line));
  const ALL = 'add atlas/exam\nkind: rule\nwhen: 14.01 10:00\nwhen: every fri (101)\nwhere: Sala 2\nfor: 101, 102\ncertainty: tentative\nuntil: 22.01\npoints: 2.5\ntext: Aduceți un pix.\nnote: Etajul 2.\nurl: Plan = https://example.org/p\nurl: https://example.org';
  assert.deepEqual(await lines(ALL), ['When: Thursday, 14 January 2027, 10:00; every Friday (group 101)', 'Where: Sala 2', 'For: groups 101, 102', 'Kind: rule', 'State: not confirmed', 'Shown until: 22 January 2027', 'Points: 2.5', 'Text: Aduceți un pix.', 'Note: Etajul 2.', 'Link: Plan: https://example.org/p; https://example.org']);
  const DUE = 'add atlas/report\nkind: deadline\nwhen: 14.01\nfor: 101';
  assert.deepEqual(await lines(DUE), ['Due: Thursday, 14 January 2027', 'For: group 101']);
  await say('jarvis ajutor');
  assert.deepEqual(await lines(ALL), ['Când: joi, 14 ianuarie 2027, ora 10:00; în fiecare vineri (grupa 101)', 'Unde: Sala 2', 'Pentru: grupele 101, 102', 'Fel: regulă', 'Stare: neconfirmat', 'Apare până pe: 22 ianuarie 2027', 'Punctaj: 2.5', 'Text: Aduceți un pix.', 'Notă: Etajul 2.', 'Link: Plan: https://example.org/p; https://example.org']);
  assert.deepEqual(await lines(DUE), ['Termen: joi, 14 ianuarie 2027', 'Pentru: grupa 101']);
  await save(DUE);
  assert.deepEqual(await lines('update #1\nkind: event\nwhen: 15.01\nfor: -\ncertainty: tentative'), [
    'Când: vineri, 15 ianuarie 2027 (înainte: joi, 14 ianuarie 2027)',
    'Pentru: se scoate (înainte: grupa 101)',
    'Fel: eveniment (înainte: termen)',
    'Stare: neconfirmat (înainte: confirmat)',
  ]);
});

test('save: a new entry shows its kind only when its other fields do not make it', async (t) => {
  const { say } = await saved(t, []);
  const kindOf = async (fields) => /\nKind: (\w+)\n/.exec(await say(`jarvis save\nadd atlas\n${fields}`))?.[1];
  for (const fields of ['when: 14.01', 'text: x', 'url: https://example.org', 'kind: event\nwhen: 14.01', 'kind: info\ntext: x', 'kind: link\nurl: https://example.org', 'kind: deadline\nwhen: 14.01']) assert.equal(await kindOf(fields), undefined, fields);
  for (const [fields, kind] of [['kind: deadline\ntext: x', 'deadline'], ['kind: rule\nwhen: 14.01', 'rule'], ['kind: info\nwhen: 14.01', 'info'], ['kind: event\ntext: x', 'event'], ['kind: link\nurl: https://example.org\ntext: x', 'link']]) assert.equal(await kindOf(fields), kind, fields);
});

test('save: a confirmed state is shown only when it is a change', async (t) => {
  const { say, save } = await saved(t, ['add atlas\nwhen: 14.01', 'add orion\nwhen: 14.01\ncertainty: tentative']);
  assert.doesNotMatch(await say('jarvis save\nadd nova\nwhen: 14.01\ncertainty: confirmed'), /State/);
  assert.doesNotMatch(await say('jarvis save\ncancel #1'), /State/);
  assert.doesNotMatch(await say('jarvis save\nmove #2\nwhen: 15.01'), /State/);
  assert.match(await say('jarvis save\nupdate #2\ncertainty: confirmed'), /\nState: confirmed \(was: not confirmed\)\n/);
  await save('update #2\ncertainty: confirmed');
  assert.match(await say('jarvis undo'), /\n- Orion is as before\. State: not confirmed\n/);
});

test('save: several changes are numbered, and told as a list that is cut', async (t) => {
  const { say } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\n\nadd parking\ntext: Closed at 22:00.'], { lang: 'ro' });
  assert.equal(await say('jarvis save\nmove #1\nwhen: every thu 10:00\n\nretire #2\n\nadd atlas/visit\nwhen: 20.01'), [
    '1. Mutare: Atlas: meeting (#1)',
    '   Când: în fiecare joi, ora 10:00 (înainte: în fiecare vineri, ora 10:00)',
    '2. Scoatere din răspunsuri: Parking (#2)',
    '   Text: Closed at 22:00.',
    '   Nu mai apare în niciun răspuns.',
    '3. Nou: Atlas: visit',
    '   Când: miercuri, 20 ianuarie 2027',
    '',
    NOT_YET_RO,
  ].join('\n'));
  assert.match(await say('jarvis da'), /^Am salvat 3 schimbări:\n- am mutat Atlas: meeting: în fiecare joi, ora 10:00\n- Parking \(#2\) nu mai apare în niciun răspuns\n- am adăugat Atlas: visit: miercuri, 20 ianuarie 2027\nNu scriu nimănui/);
  const many = (n) => `jarvis save\n${Array.from({ length: n }, (_, k) => `add s${k}/info\ntext: t`).join('\n\n')}`;
  await say(many(20));
  assert.match(await say('jarvis da'), /^Am salvat 20 de schimbări:\n(?:- am adăugat S\d: info\n){5}și încă 15\n/);
  await say('jarvis help');
  await say(many(6));
  assert.match(await say('jarvis yes'), /^Saved 6 changes:\n(?:- added S\d: info\n){5}and 1 more\n/);
});

test('save: of more than ten changes, those that only remove an entry have one line each', async (t) => {
  const names = Array.from({ length: 11 }, (_, n) => `s${n + 1}/lab`);
  const { say } = await saved(t, [names.map((name, n) => `add ${name}\nwhen: every fri ${n + 8}:00\nwhere: Room ${n + 1}\ntext: Bring a pen.`).join('\n\n'), 'add parking\ntext: Closed at 22:00.']);
  const preview = async (count, more = '') => (await say(`jarvis save\n${Array.from({ length: count }, (_, n) => `retire #${n + 1}`).join('\n\n')}${more}`)).split('\n\n')[0].split('\n');
  const ten = await preview(10);
  assert.equal(ten.length, 50);
  assert.deepEqual(ten.slice(0, 5), ['1. Remove from the answers: S1: lab (#1)', '   When: every Friday, 08:00', '   Where: Room 1', '   Text: Bring a pen.', '   No answer shows it any more.']);
  const eleven = await preview(11);
  assert.deepEqual([eleven.length, eleven[0], eleven[10]], [11, '1. Remove from the answers: S1: lab (#1): every Friday, 08:00, Room 1', '11. Remove from the answers: S11: lab (#11): every Friday, 18:00, Room 11']);
  // What is only cancelled or changed is still shown in full.
  assert.deepEqual((await preview(10, '\n\ncancel #12')).slice(9), ['10. Remove from the answers: S10: lab (#10): every Friday, 17:00, Room 10', '11. Cancel: Parking (#12)', '   Text: Closed at 22:00.', '   It stays in the answers, marked as cancelled.']);
  await say('jarvis ajutor');
  assert.equal((await preview(11))[0], '1. Scoatere din răspunsuri: S1: lab (#1): în fiecare vineri, ora 08:00, Room 1');
  assert.match(await say('jarvis da'), /^Am salvat 11 schimbări:\n/);
});

test('save: only in a private chat is its author told that nobody hears of it, and only when somebody may have to', async (t) => {
  const { say } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\n\nadd parking\ntext: Closed at 22:00.']);
  const group = { level: 'group', chatId: 'g@g.us' };
  const told = async (text, over) => {
    await say(`jarvis save\n${text}`, 'boss', over);
    return /I write to nobody about it\. If a group has to know, ask me there: jarvis (.+)\.\n/.exec(await say('jarvis yes', 'boss', over))?.[1];
  };
  assert.equal(await told('update #1\nnote: x', group), undefined);
  for (const change of ['update #1\nnote: y', 'fix #1\nnote: z', 'move #1\nwhere: B1', 'cancel #1']) assert.equal(await told(change), 'atlas meeting', change);
  for (const change of ['retire #2', 'alias atlas\nto: hq', 'link atlas\nto: parking']) assert.equal(await told(change), undefined, change);
  assert.equal(await told('alias atlas\nto: base\n\nretire #1\n\nadd atlas/visit\ntext: x'), 'atlas visit'); // the only one that can be asked about
  assert.equal(await told('add atlas/tour\ntext: x\n\nupdate #3\nnote: y'), 'what is new?'); // one question that shows both
  assert.equal(await told('add atlas/trip\nwhen: 20.01\ncertainty: tentative'), 'atlas trip');
  assert.equal(await told('update #5\ncertainty: confirmed'), 'what is new?'); // the entry looks as it did, but for two words
  assert.match(await say('jarvis what is new?', 'guest'), /\n- Atlas: trip \(changed\): Wednesday, 20 January 2027 \(was: not confirmed\)$/m);
  await say('jarvis weeks 05.10.2026 14');
  assert.match(await say('jarvis yes'), /^Saved\. I numbered the weeks: [^\n]+\.\njarvis undo takes back the last save, whoever made it\.$/);
});

test('save: a group that sends the suggested question gets the entry, whatever is in its name', async (t) => {
  const { say } = await saved(t, []);
  for (const name of ['Fizică/Examen parțial 2', 'Atlas/raport 1.2', 'R&D/Q1 2027 review', 'Școala nr. 5/ședință cu părinții', 'IT/training', 'birou-nou/intalnire']) {
    await say(`jarvis save\nadd ${name}\ntext: Bring a pen.`);
    const [, question] = /ask me there: (jarvis [\p{L}\p{N} ]+)\./u.exec(await say('jarvis yes'));
    const answer = await say(question, 'guest', { level: 'group', chatId: 'g@g.us' });
    assert.match(answer, /^[^\n]+: [^\n]+\nBring a pen\./, `${name}: ${question}`);
    assert.equal(answer.split('\n').filter((line) => line === 'Bring a pen.').length, 1, question);
    await say('jarvis undo');
  }
  // A name that is also an everyday word is found only in capitals.
  for (const [name, question, title] of [['IT', 'jarvis IT', 'IT'], ['Mai', 'jarvis MAI', 'Mai'], ['Și/plan', 'jarvis SI plan', 'ȘI: plan'], ['atlas/IT', 'jarvis atlas IT', 'Atlas: IT'], ['IT support', 'jarvis it support', 'IT support']]) {
    await say(`jarvis save\nadd ${name}\ntext: Bring a pen.`);
    assert.equal(/ask me there: (.+)\.\n/.exec(await say('jarvis yes'))?.[1], question);
    assert.ok((await say(question, 'guest', { level: 'group', chatId: 'g@g.us' })).startsWith(`${title}\nBring a pen.\n`), question);
    await say('jarvis undo');
  }
});

test('save: a message that starts with a mention keeps its lines', async () => {
  const { store, say } = setup();
  assert.match(await say('@jarvis save\nadd atlas/invoice\ntext: unu\n doi'), /\nText: unu\n {3}doi\n/); // no line of the text looks like a field
  store.close();
});

test('save: only a new first part of a name is pointed out, because a slip hides there', async (t) => {
  const { say, save } = await saved(t, ['add orion/meeting\nwhen: 13.01']);
  const preview = (text) => say(`jarvis save\n${text}`);
  assert.match(await preview('add Oroin/meeting\nwhen: 13.01'), /\nOroin is a new name: nothing else is saved under it\.\n\n/);
  assert.match(await preview('add Inventory\ntext: x'), /\nInventory is a new name: /);
  assert.equal((await preview('add oroin/a\ntext: x\n\nadd oroin/b\ntext: x')).match(/is a new name/g).length, 1);
  for (const text of ['add orion/workshop\nwhen: 19.01', 'update #1\nnote: x']) assert.doesNotMatch(await preview(text), /new name/, text);
  await save('alias orion\nto: export project');
  assert.doesNotMatch(await preview('add export project/visit\nwhen: 19.01'), /new name/);
  await say('jarvis ajutor');
  assert.match(await preview('add Oroin/meeting\nwhen: 13.01'), /\nOroin e un nume nou: încă nu e salvat nimic cu el\.\n\n/);
});

test('save: an entry that has the same name is shown with its time, or else with its text in short', async (t) => {
  const { say } = await saved(t, ['add orion/meeting\nwhen: 13.01 14:00\ntext: x\n\nadd orion/rules\ntext: Everybody signs the book.\n and leaves the badge.\n\nadd orion/form\nurl: Form = https://example.org/f']);
  const preview = async (text) => (await say(`jarvis save\n${text}`)).split('\n').filter((line) => /^There is already|^Există deja/.test(line));
  const rest = (n) => ` This would be one more. To change that one, start with update #${n} instead of add.`;
  assert.deepEqual(await preview('add orion/meeting\nwhen: 14.01'), [`There is already Orion: meeting (#1): Wednesday, 13 January 2027, 14:00.${rest(1)}`]);
  assert.deepEqual(await preview('add orion/meeting\ntext: Bring a pen.'), [`There is already Orion: meeting (#1): Wednesday, 13 January 2027, 14:00.${rest(1)}`]); // also of another kind
  assert.deepEqual(await preview('add orion/rules\ntext: y'), [`There is already Orion: rules (#2): Everybody signs the book. and leaves the badge.${rest(2)}`]);
  assert.deepEqual(await preview('add orion/form\ntext: y'), [`There is already Orion: form (#3): Form: https://example.org/f.${rest(3)}`]);
  for (const text of ['add orion/workshop\nwhen: 14.01', 'update #1\nwhen: 14.01', 'add orion\ntext: y']) assert.deepEqual(await preview(text), [], text);
  await say('jarvis ajutor');
  assert.deepEqual(await preview('add orion/meeting\nwhen: 14.01'), ['Există deja Orion: meeting (#1): miercuri, 13 ianuarie 2027, ora 14:00. Asta s-ar adăuga pe lângă ce există, cu același nume. Ca să schimbi ce există, începe cu update #1 în loc de add.']);
});

test('save: a name beside one that is saved, and not under it, is pointed out', async (t) => {
  const { say } = await saved(t, ['add atlas/meeting\nwhen: 14.01', 'add birou-nou/mutare\nwhen: 15.02']);
  const line = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').find((l) => /is not under|nu e la/.test(l));
  assert.equal(await line('add atlas meeting\nwhen: 15.01'), 'Atlas meeting is not under Atlas, which is there already. To put it there, begin with add atlas/meeting.');
  assert.equal(await line('add Birou nou cheie\ntext: x'), 'Birou nou cheie is not under Birou nou, which is there already. To put it there, begin with add birou-nou/cheie.');
  for (const text of ['add atlas/visit\nwhen: 15.01', 'add atlasul\ntext: x', 'update #1\nnote: x']) assert.equal(await line(text), undefined, text);
  await say('jarvis ajutor');
  assert.equal(await line('add atlas meeting\nwhen: 15.01'), 'Atlas meeting nu e la Atlas, care există deja. Ca să fie acolo, începe cu add atlas/meeting.');
});

test('save: a time that takes the place of others says what goes, and how to keep it', async (t) => {
  const { say, save } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00', 'add fizica/lab\nwhen: 12.01 12:00 (101)\nwhen: 13.01 12:00 (102, 103)']);
  const last = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').at(-1);
  // One day in place of what is every week.
  assert.equal(await last('move #1\nwhen: 14.01 12:00'), 'This takes the place of all its days. To change one day only, send jarvis no, then jarvis save update #1 and under it note: this time on Thursday, 14 January, 12:00.');
  assert.match(await last('move #1\nwhen: every thu 10:00'), /^When: every Thursday/);
  // A group that has no time any more.
  assert.equal(await last('move #2\nwhen: 14.01 12:00 (101)'), 'Groups 102, 103 have no time any more. To keep the old one, write it too: when: wed 13.01.2027 12:00 (102, 103).');
  assert.equal(await last('move #2\nwhen: 14.01 12:00 (102)'), 'Group 101 has no time any more. To keep the old one, write it too: when: tue 12.01.2027 12:00 (101).');
  for (const text of ['move #2\nwhen: 14.01 12:00', 'move #2\nwhen: 14.01 12:00 (101)\nwhen: 13.01 12:00 (102, 103)']) assert.match(await last(text), /^(?:When: |- )/, text);
  await say('jarvis nu');
  await save('update #1\nnote: nu pe 8 ianuarie');
  await say('jarvis ajutor');
  assert.equal(await last('move #1\nwhen: 14.01 12:00'), 'Asta înlocuiește toate zilele. Ca să schimbi o singură zi, trimite jarvis nu, apoi jarvis save update #1 și sub el note: de data asta joi, 14 ianuarie, ora 12:00.');
  assert.equal(await last('move #2\nwhen: 14.01 12:00 (102)'), 'Grupa 101 rămâne fără oră. Ca să o păstrezi pe cea veche, scrie-o și pe ea: when: tue 12.01.2027 12:00 (101).');
});

test('save: a day that has passed, and something due that is no deadline, are pointed out', async (t) => {
  const { say } = await saved(t, []);
  const last = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').slice(1).filter((l) => !/new name|nume nou/.test(l)).at(-1);
  assert.equal(await last('add atlas/visit\nwhen: 12.12'), 'That day has passed. If you mean another year, write it too, such as 12.12.2027.');
  for (const text of ['add atlas/visit\nwhen: 22.12', 'add atlas/visit\nwhen: 20.12 - 3.01', 'add atlas/visit\nwhen: 12.12\nwhen: 14.01']) assert.match(await last(text), /^(?:When: |- )/, text);
  const DUE = 'This is not among the deadlines. If it is one, add kind: deadline.';
  for (const text of ['add atlas/plan\nwhen: 14.01 23:59', 'add atlas/plan\nwhen: 14.01\npoints: 10']) assert.equal(await last(text), DUE, text);
  for (const text of ['add atlas/plan\nkind: deadline\nwhen: 14.01 23:59', 'add atlas/plan\nwhen: 14.01 10:00']) assert.notEqual(await last(text), DUE, text);
  await say('jarvis ajutor');
  assert.equal(await last('add atlas/visit\nwhen: 12.12'), 'Ziua aceea a trecut. Dacă te gândești la alt an, scrie-l și pe el, de exemplu 12.12.2027.');
  assert.equal(await last('add atlas/plan\nwhen: 14.01 23:59'), 'Asta nu apare la termene. Dacă e un termen, adaugă kind: deadline.');
});

test('save: a last day that hides an entry before it takes place, or that has passed, is pointed out', async (t) => {
  const { say, save } = await saved(t, ['add atlas/visit\nwhen: 20.01\nuntil: 22.01', 'add atlas/course\nwhen: every fri 10:00', 'add atlas/lift\ntext: Out of order.', 'add atlas/old\nwhen: 1.12']);
  await say('jarvis weeks 05.10.2026 14 21.12-03.01'); // week 13 begins on 11 January, week 14 on the 18th
  await say('jarvis yes');
  const remarks = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').filter((l) => /no answer shows|has passed|niciun răspuns|a trecut/i.test(l) && !/\((?:past|a trecut)\)$/.test(l));
  const early = (day) => [`No answer shows this after ${day} January 2027, although it takes place later. Save the last day to register as a deadline of its own.`];
  const LATE = ['10 December 2026 has passed, so no answer shows this. If you mean another year, write it too.'];
  const PAST = ['That day has passed. If you mean another year, write it too, such as 12.12.2027.'];
  for (const [text, said] of [
    ['add atlas/trip\nwhen: 30.01\nuntil: 10.01', early(10)],
    ['add atlas/trip\nwhen: 18.01 - 05.02\nuntil: 22.01', early(22)], // cut off in the middle
    ['add atlas/trip\nwhen: 12.01\nwhen: 14.01\nuntil: 12.01', early(12)],
    ['add atlas/trip\nkind: deadline\nwhen: 14.01\nuntil: 12.01', ['No answer shows this after 12 January 2027, although it is due later.']],
    ['add atlas/trip\nwhen: every fri\nwhen: 14.01\nuntil: 12.01', early(12)],
    ['add atlas/trip\nwhen: week 14\nuntil: 17.01', early(17)],
    ['update #1\nuntil: 19.01', early(19)],
    ['update #1\nwhen: 28.01\nuntil: 25.01', early(25)],
    ['add atlas/trip\nwhen: 30.01\nuntil: 10.12', LATE],
    ['add atlas/trip\nwhen: every fri\nuntil: 10.12', LATE],
    ['add atlas/trip\nwhen: tbd\nuntil: 10.12', LATE],
    ['add atlas/trip\ntext: x\nuntil: 10.12', LATE],
    ['update #1\nuntil: 10.12', LATE],
    ['update #3\nuntil: 10.12', LATE],
    ['add atlas/trip\nwhen: 12.12\nuntil: 10.12', PAST], // one remark is enough
    // The usual last day.
    ['add atlas/trip\nwhen: every fri\nuntil: 22.01', []],
    ['add atlas/trip\nwhen: 14.01\nuntil: 14.01', []],
    ['add atlas/trip\nwhen: 14.01\nuntil: 15.01', []],
    ['add atlas/trip\nkind: deadline\nwhen: 14.01\nuntil: 14.01', []],
    ['add atlas/trip\nwhen: 18.01 - 22.01\nuntil: 22.01', []],
    ['add atlas/trip\nwhen: tbd\nuntil: 10.01', []],
    ['add atlas/trip\nwhen: week 14\nuntil: 22.01', []], // the Friday of that week
    ['add atlas/trip\nwhen: week 30\nuntil: 10.01', []],
    ['add atlas/trip\ntext: x\nuntil: 22.12', []], // today
    ['update #1\nuntil: -', []],
    ['update #1\nwhen: 28.01', []], // the old last day goes away
    ['update #2\nuntil: 22.01', []],
    ['update #4\nuntil: 10.12', []],
  ]) assert.deepEqual(await remarks(text), said, text);
  // It is said once, and not at every later change of the entry.
  await save('update #1\nuntil: 19.01');
  for (const text of ['update #1\ntext: Bring food.', 'move #1\nwhere: Room 2']) assert.deepEqual(await remarks(text), [], text);
  await say('jarvis ajutor');
  assert.deepEqual(await remarks('update #1\nuntil: 10.01'), ['După 10 ianuarie 2027 nu mai apare în niciun răspuns, deși are loc mai târziu. Ultima zi de înscriere se salvează separat, ca termen.']);
  assert.deepEqual(await remarks('add atlas/trip\nkind: deadline\nwhen: 14.01\nuntil: 12.01'), ['După 12 ianuarie 2027 nu mai apare în niciun răspuns, deși termenul e mai târziu.']);
  for (const text of ['update #1\nuntil: 10.12', 'add atlas/trip\ntext: x\nuntil: 10.12']) assert.deepEqual(await remarks(text), ['10 decembrie 2026 a trecut, așa că nu apare în niciun răspuns. Dacă te gândești la alt an, scrie-l și pe el.'], text);
  assert.deepEqual(await remarks('update #2\nuntil: 22.01'), []);
  // What is cancelled does not take place later, unless a new time puts it back.
  await save('cancel #1');
  assert.deepEqual(await remarks('update #1\nuntil: 10.01'), []);
  assert.deepEqual(await remarks('update #1\nwhen: 28.01\nuntil: 10.01'), ['După 10 ianuarie 2027 nu mai apare în niciun răspuns, deși are loc mai târziu. Ultima zi de înscriere se salvează separat, ca termen.']);
  await say('jarvis help');
  assert.deepEqual((await say('jarvis save\nupdate #1\nuntil: 10.01')).split('\n\n')[0].split('\n').slice(1), ['Shown until: 10 January 2027 (was: 19 January 2027)', 'It stays marked as cancelled.']);
  for (const [text, said] of [['update #1\nwhen: 28.01\nuntil: 10.01', early(10)], ['update #1\nuntil: 10.12', LATE]]) assert.deepEqual(await remarks(text), said, text);
});

test('save: a new note says that it takes the place of the old one', async (t) => {
  const { say, save } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\nnote: not on 8 January', 'add atlas/visit\nwhen: 14.01']);
  const last = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').at(-1);
  assert.equal(await last('update #1\nnote: not on 15 January'), 'The old note goes away. To keep it, write both in one.');
  for (const text of ['update #1\nnote: -', 'update #2\nnote: Bring a pen.', 'move #1\nwhere: Room 2']) assert.doesNotMatch(await last(text), /old note/, text);
  // One that has the old one in it keeps it, on a line of its own or on the same one.
  await save('update #1\nnote: Not on 8 January.');
  for (const text of ['update #1\nnote: Not on 8 January.\n Not on 15 January.', 'update #1\nnote: not on 8 January, not on 15 January']) assert.match(await last(text), /not on 15 January\.? \(was: Not on 8 January\.\)$/i, text);
  assert.equal(await last('update #1\nnote: not on 15 January'), 'The old note goes away. To keep it, write both in one.');
  // The 8 January at the end of "18 January" is not the old day.
  await save('update #1\nnote: 8 January: starts at 12:00.');
  assert.equal(await last('update #1\nnote: 18 January: starts at 12:00.'), 'The old note goes away. To keep it, write both in one.');
  await say('jarvis ajutor');
  assert.equal(await last('update #1\nnote: nu pe 15 ianuarie'), 'Nota veche dispare. Ca să o păstrezi, scrie-le pe amândouă într-una singură.');
});

test('plain words: a second day off stands beside the first one, so no note is said to go away', async (t) => {
  const { ask } = fakeModel(...['not on 22 January', 'nu pe 22 ianuarie'].map((note) => ({ changes: [{ ...NOTHING, verb: 'update', target: '#1', note }], questions: [] })));
  const { say } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\nnote: Not on 15 January.'], { ask });
  assert.equal(await say('jarvis save The Atlas meeting is not held on 22 January either.'), `Change: Atlas: meeting (#1)\nNote: Not on 15 January.\n   not on 22 January (was: Not on 15 January.)\n\n${NOT_YET_PLAIN}`);
  await say('jarvis no');
  assert.match(await say('jarvis save Ședința Atlas nu se ține nici pe 22 ianuarie.'), /\nNotă: Not on 15 January\.\n {3}nu pe 22 ianuarie \(înainte: Not on 15 January\.\)\n\nÎncă nu am salvat nimic\. /);
});

test('save: cancelling and removing show what goes, and what happens to it', async (t) => {
  const { say } = await saved(t, ['add orion/meeting\nwhen: 13.01 14:00-15:00\nwhere: Room 5\nfor: 101\ncertainty: tentative\n\nadd parking\nkind: rule\ntext: Closed at 22:00.']);
  assert.equal(await say('jarvis save\ncancel #1\nnote: No room.'), `Cancel: Orion: meeting (#1)\nWhen: Wednesday, 13 January 2027, 14:00-15:00\nWhere: Room 5\nFor: group 101\nNote: No room.\nIt stays in the answers, marked as cancelled.\n\n${NOT_YET}`);
  await say('jarvis no');
  assert.equal(await say('jarvis save\nretire #2'), `Remove from the answers: Parking (#2)\nKind: rule\nText: Closed at 22:00.\nNo answer shows it any more.\n\n${NOT_YET}`);
  await say('jarvis nu');
  assert.equal(await say('jarvis save\ncancel #1'), `Anulare: Orion: meeting (#1)\nCând: miercuri, 13 ianuarie 2027, 14:00-15:00\nUnde: Room 5\nPentru: grupa 101\nRămâne în răspunsuri, cu mențiunea ANULAT.\n\n${NOT_YET_RO}`);
  await say('jarvis nu');
  assert.equal(await say('jarvis save\nretire #2'), `Scoatere din răspunsuri: Parking (#2)\nFel: regulă\nText: Closed at 22:00.\nNu mai apare în niciun răspuns.\n\n${NOT_YET_RO}`);
});

test('save: cancelling what takes place more than once says how to leave out one day, which can be sent as it is', async (t) => {
  const { store, say, save } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\n\nadd atlas/visit\nwhen: 20.12\nwhen: 19.01\nwhen: 12.01\n\nadd atlas/old\nwhen: 1.12\nwhen: 2.12']);
  await say('jarvis weeks 05.10.2026 14 21.12-03.01');
  await say('jarvis yes');
  const last = async (text) => (await say(`jarvis save\n${text}`)).split('\n\n')[0].split('\n').at(-1);
  assert.equal(await last('cancel #1'), 'This cancels all its days, for good. To change one day only, send jarvis no, then jarvis save update #1 and under it note: not on 8 January.'); // after the break
  assert.match(await last('cancel #2'), /note: not on 12 January\.$/); // the next one, and not the first in the list
  assert.equal(await last('cancel #3'), 'It stays in the answers, marked as cancelled.'); // none is left to leave out
  await save('cancel #1');
  assert.equal(await last('cancel #1\nnote: x'), 'It stays in the answers, marked as cancelled.');
  assert.match(await say('jarvis undo'), /^Your last change is not saved yet, so I took nothing back\. jarvis no drops it\. /);
  await say('jarvis no');
  await say('jarvis undo');
  await say('jarvis ajutor');
  assert.equal(await last('cancel #1'), 'Asta anulează toate zilele, definitiv. Ca să schimbi o singură zi, trimite jarvis nu, apoi jarvis save update #1 și sub el note: nu pe 8 ianuarie.');
  await say('jarvis nu');
  await save('update #1\nnote: nu pe 8 ianuarie');
  assert.deepEqual([store.kb.head(1).status, store.kb.head(1).note], ['active', 'nu pe 8 ianuarie']);
});

test('undo: says how each thing is now, and gives what was saved to be sent again', async (t) => {
  const { store, say, save } = await saved(t, ['add atlas/meeting\nwhen: every fri 10:00\nwhere: Sala 2\ntext: Bring the plan.\n\nadd parking\ntext: Closed at 22:00.\n\nadd orion/form\nurl: Form = https://example.org/f']);
  const saying = () => store.kb.heads().map(({ lineage, key, status, when, where, text, note, urls }) => ({ lineage, key, status, when, where, text, note, urls }));
  const undone = async (change) => {
    const before = saying();
    await save(change);
    const out = await say('jarvis undo');
    assert.deepEqual(saying(), before, change);
    const [head, rest] = out.split('\n\nTo save it again, send:\n');
    assert.equal(rest, `jarvis save\n${change}`);
    assert.match(head, /^Took back the last save:\n/);
    return head.split('\n').slice(1);
  };
  assert.deepEqual(await undone('move #1\nwhen: every thu 10:00\nwhere: Sala 4'), ['- Atlas: meeting is as before: every Friday, 10:00, Sala 2']);
  assert.deepEqual(await undone('update #2\ntext: Closed at 23:00.'), ['- Parking is as before. Text: Closed at 22:00.']);
  assert.deepEqual(await undone('update #3\nnote: x'), ['- Orion: form is as before. Note: removed']);
  assert.deepEqual(await undone('cancel #1\nnote: No room.'), ['- Atlas: meeting is back: every Friday, 10:00, Sala 2']);
  assert.deepEqual(await undone('retire #2'), ['- Parking is back: Closed at 22:00.']);
  assert.deepEqual(await undone('add Școala/ședință cu părinții\nwhen: 20.01'), ['- Școala: ședință cu părinții (#4) is no longer saved, because it was new']); // the base has forgotten this name
  assert.deepEqual(await undone('alias atlas\nto: hq'), ['- Atlas is no longer called: hq']);
  assert.deepEqual(await undone('link atlas\nto: orion'), ['- Atlas is no longer connected with: Orion']);
  assert.deepEqual(await undone('retire #2\n\nadd hall\ntext: x\n\nupdate #1\nnote: y'), ['- Parking is back: Closed at 22:00.', '- Hall (#5) is no longer saved, because it was new', '- Atlas: meeting is as before. Note: removed']);
  const many = await undone(Array.from({ length: 7 }, (_, n) => `add s${n}\ntext: x`).join('\n\n'));
  assert.deepEqual([many.length, many[0], many.at(-1)], [6, '- S0 (#6) is no longer saved, because it was new', 'and 2 more']);
});

test('undo: says when the save was not made today, or by somebody else, who has a number only in a private chat', async (t) => {
  const { say } = await saved(t, []);
  const NUMBER = '40712345678@s.whatsapp.net';
  const undo = async (over) => (await say('jarvis undo', 'boss', over)).split('\n')[0];
  await say(`jarvis admin add ${NUMBER}`);
  const save = async (sender) => {
    await say('jarvis save\nadd atlas\ntext: x', sender);
    assert.match(await say('jarvis yes', sender), /^Saved/);
  };
  await save(NUMBER);
  assert.equal(await undo(), 'Took back the last save, made by +40712345678:');
  await save(NUMBER);
  assert.equal(await undo({ level: 'group', chatId: 'g' }), 'Took back the last save, made by another admin:');
  await save('boss');
  await save(NUMBER);
  t.mock.timers.setTime(new Date('2026-12-24T09:00').getTime());
  assert.equal(await undo(), 'Took back the last save, of 22 December, made by +40712345678:');
  assert.equal(await undo(), 'Took back the last save, of 22 December:');
  await save(NUMBER);
  t.mock.timers.setTime(new Date('2026-12-26T09:00').getTime());
  await say('jarvis ajutor');
  assert.equal(await undo(), 'Am retras ultima salvare, din 24 decembrie, făcută de +40712345678:');
});

test('undo: what was cancelled before stays cancelled, and a save that had changed nothing is told so', async (t) => {
  const { say, save } = await saved(t, ['add atlas/meeting\nwhen: 14.01 10:00', 'cancel #1', 'alias atlas\nto: hq']);
  const now = async () => (await say('jarvis undo')).split('\n')[1];
  await save('alias atlas\nto: hq');
  assert.equal(await now(), 'It had changed nothing.');
  await save('move #1\nwhen: 15.01');
  assert.equal(await now(), '- Atlas: meeting is as before, marked as cancelled: Thursday, 14 January 2027, 10:00');
  await save('retire #1');
  assert.equal(await now(), '- Atlas: meeting is back, marked as cancelled: Thursday, 14 January 2027, 10:00');
});

test('undo: in Romanian too, also for the numbered weeks', async (t) => {
  const { say } = await saved(t, [], { lang: 'ro' });
  const undone = async (message) => {
    await say(message);
    await say('jarvis da');
    return say('jarvis undo');
  };
  const again = (message) => `\n\nCa să salvezi din nou, trimite:\n${message}`;
  const add = 'jarvis save\nadd atlas/ședință\nwhen: 14.01 10:00\nwhere: Sala 2\n\nadd parcare\ntext: x';
  assert.equal(await undone(add), `Am retras ultima salvare:\n- Atlas: ședință (#1) nu mai apare, pentru că era ceva nou\n- Parcare (#2) nu mai apare, pentru că era ceva nou${again(add)}`);
  await say(add);
  await say('jarvis da');
  const move = 'jarvis save\nmove atlas/ședință\nwhen: 15.01';
  assert.equal(await undone(move), `Am retras ultima salvare:\n- Atlas: ședință e ca înainte: joi, 14 ianuarie 2027, ora 10:00, Sala 2${again(move)}`);
  assert.match(await undone('jarvis save\nretire parcare'), /\n- Parcare a revenit: x\n/);
  assert.match(await undone('jarvis save\nalias atlas\nto: sediu\n\nlink atlas\nto: parcare'), /\n- Atlas nu se mai numește: sediu\n- Atlas nu mai are legătură cu: Parcare\n/);
  const first = 'jarvis weeks 05.10.2026 14 21.12-03.01';
  assert.equal(await undone(first), `Am retras ultima salvare:\n- Săptămânile nu mai au numere${again(first)}`);
  await say(first);
  await say('jarvis da');
  assert.match(await undone('jarvis weeks 12.10.2026 14'), /\n- Săptămânile sunt numerotate ca înainte: săptămâna 1 începe pe 5 octombrie, săptămâna 14 pe 18 ianuarie 2027; pauze: 21 decembrie - 3 ianuarie 2027\n\n[^\n]+\njarvis weeks 12\.10\.2026 14$/);
});

test('undo: the block it shows can be sent as it is, with the formatting that somebody typed', async (t) => {
  const { store, say, save } = await saved(t, []);
  await save('add atlas/exam\ntext: *Important*: come at 9\n and bring_a_pen');
  const [, block] = (await say('jarvis undo')).split('send:\n');
  await say(block);
  await say('jarvis yes');
  assert.equal(store.kb.heads()[0].text, '*Important*: come at 9\nand bring_a_pen');
});

test('save: its own replies are in both languages, and each says that nothing was saved', async (t) => {
  const { say } = await saved(t, []);
  assert.equal(await say('jarvis save'), 'Write after jarvis save, in the same message, what is new or what has changed. On a computer, Shift+Enter makes a new line. jarvis help save shows examples. Nothing was saved.');
  await say('jarvis ajutor');
  assert.equal(await say('jarvis save'), 'Scrie după jarvis save, în același mesaj, ce e nou sau ce s-a schimbat. Pe calculator, Shift+Enter face un rând nou. jarvis ajutor save îți dă exemple. Nu am salvat nimic.');
});

test('save: problems name the line, and no drops the proposal', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis save\nadd atlas/invoice\nloc: x\ntext: y'), /^Nothing was saved:\n- loc: x: there is no field loc\. A place goes in where: x\.$/);
  assert.match(await say('jarvis save\nadd atlas/invoice\ntext: y\n\nBring a pen.'), /\n- Bring a pen\.: after an empty line a new change begins\. If this line belongs to the text higher up, remove the empty line\. If not, begin it with [^.]+\.$/);
  assert.equal(await say('jarvis yes'), 'You have nothing to confirm here. A change waits for 15 minutes, only in the chat where you sent it, and only until you send another one or I restart.');
  await say('jarvis save\nadd atlas/invoice\ntext: y');
  assert.equal(await say('jarvis no'), 'Dropped. Nothing was saved.'); // whoever typed the lines has them
  assert.match(await say('jarvis no'), /You have nothing to confirm/);
  assert.match(await say('jarvis save'), /jarvis help save/);
  assert.match(await say('jarvis help save'), /leave out passwords and private phone numbers\. The other admins can see who changed what\./);
  await say('jarvis ce știi despre atlas?'); // the fixed form shows no language, so the reply is in the one written last
  assert.match(await say('jarvis save\nadd atlas/invoice\nloc: x\ntext: y'), /^Nu am salvat nimic:\n- loc: x: nu există câmpul loc\. Locul se scrie where: x\.$/);
  assert.match(await say('jarvis yes'), /^Nu ai nimic de confirmat aici\. /);
  store.close();
});

test('save: only an admin can propose, confirm, list or undo', async () => {
  const { store, say } = setup();
  for (const text of ['jarvis save\nadd atlas/invoice\ntext: x', 'jarvis list', 'jarvis undo', 'jarvis yes', 'jarvis no']) {
    assert.match(await say(text, 'guest'), /^Only my admins can (?:change what I know|send that)/m, text);
  }
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('list: entries with their numbers, one subject, one history', async (t) => {
  const { say, save } = await saved(t, [], { resolveUser: (id) => (id === 'boss' ? '40700000001@s.whatsapp.net' : id) });
  assert.equal(await say('jarvis list'), 'Nothing is saved yet.');
  await save('add atlas/invoice\ntext: prima\n\nadd orion/report\ntext: a doua\nuntil: 22.01.2027');
  await save('fix #1\ntext: corect');
  assert.equal(await say('jarvis list'), 'Saved (2)\n- #2 orion/report info, until 22 January 2027: a doua\n- #1 atlas/invoice info: corect');
  assert.doesNotMatch(await say('jarvis list atlas'), /orion/);
  assert.equal(await say('jarvis list #1'), 'History of #1 atlas/invoice\n- 22 December, by +40700000001: added: text: prima\n- 22 December, by +40700000001: corrected: text: corect');
  assert.equal(await say('jarvis list #1', 'boss', { level: 'group', chatId: 'g@g.us' }), 'History of #1 atlas/invoice\n- 22 December: added: text: prima\n- 22 December: corrected: text: corect'); // a group does not see who
  assert.equal(await say('jarvis list 9'), 'There is no #9. jarvis list shows the numbers.');
  assert.equal(await say('jarvis list deadlines'), 'Nothing is saved under deadlines. To ask about it, leave out list: jarvis deadlines.');
});

test('list: in Romanian too, with the fixed form as it is typed', async (t) => {
  const { say } = await saved(t, [], { lang: 'ro', resolveUser: () => '40700000001@s.whatsapp.net' });
  assert.equal(await say('jarvis list'), 'Încă nu e nimic salvat.');
  for (const text of ['add atlas/review\nwhen: 14.01 10:00\nwhere: Sala 2\nfor: 101\ncertainty: tentative', 'cancel #1\nnote: Nu avem sală.', 'move #1\nwhen: 15.01', 'add regula\nkind: rule\ntext: x\nuntil: 22.01']) {
    await say(`jarvis save\n${text}`);
    await say('jarvis da');
  }
  await say('jarvis undo');
  assert.equal(await say('jarvis list'), 'Informații salvate (1)\n- #1 atlas/review eveniment, neconfirmat, pentru 101: vineri, 15 ianuarie 2027; Sala 2');
  await say('jarvis undo');
  assert.equal(await say('jarvis list'), 'Informații salvate (1)\n- #1 atlas/review eveniment, anulat, pentru 101: joi, 14 ianuarie 2027, ora 10:00; Sala 2');
  await say('jarvis undo');
  await say('jarvis save\nretire #1');
  await say('jarvis da');
  const by = '- 22 decembrie, +40700000001, ';
  assert.equal(await say('jarvis list 1'), [
    'Istoric pentru #1 atlas/review',
    `${by}adăugare: when: thu 14.01.2027 10:00; where: Sala 2; for: 101; certainty: tentative`,
    `${by}anulare: note: Nu avem sală.`,
    `${by}mutare: nu mai are mențiunea ANULAT; when: fri 15.01.2027; fără note`,
    `${by}salvare retrasă, deci are din nou mențiunea ANULAT; din nou when: thu 14.01.2027 10:00; note: Nu avem sală.`,
    `${by}salvare retrasă, deci nu mai are mențiunea ANULAT; din nou fără note`,
    `${by}scoatere din răspunsuri`,
  ].join('\n'));
  assert.match(await say('jarvis list 1', 'boss', { level: 'group', chatId: 'g@g.us' }), /\n- 22 decembrie, adăugare: when: /);
  assert.equal(await say('jarvis list 9'), 'Nu există #9. jarvis list arată numerele.');
  assert.equal(await say('jarvis list ceva'), 'Nu e nimic salvat la ceva. Ca să întrebi, scrie fără list: jarvis ceva.');
});

test('list: finds an entry by one word of its name, and gives the number of what is gone', async (t) => {
  const { say, save } = await saved(t, ['add Birou nou/mutare\nwhen: 15.02', 'add atlas/meeting\nwhen: 14.01', 'add orion/meeting\nwhen: 15.01', 'add atlas/old plan\ntext: x']);
  const first = async (text) => (await say(`jarvis list ${text}`)).split('\n').slice(1).filter((l) => l.startsWith('- ')).map((l) => /#\d+ \S+/.exec(l)[0]);
  assert.deepEqual(await first('birou'), ['#1 birou-nou/mutare']);
  assert.deepEqual(await first('meeting'), ['#3 orion/meeting', '#2 atlas/meeting']);
  assert.match(await say('jarvis list atlas'), /^Saved \(2\)\n- #4 [^\n]+\n- #2 [^\n]+\njarvis list #4 shows how the first one has changed\.$/);
  await save('retire #4\n\nretire #3');
  // The number of what is gone brings back its text.
  assert.equal(await say('jarvis list orion'), 'Nothing is saved under orion any more. What was there: jarvis list #3.');
  assert.match(await say('jarvis list #3'), /^History of #3 orion\/meeting\n[\s\S]+: removed from the answers$/);
  await say('jarvis ajutor');
  assert.equal(await say('jarvis list orion'), 'Nu mai e nimic salvat la orion. Ce era acolo: jarvis list #3.');
});

test('list: a name of several words is a name, and any other sentence a question', async (t) => {
  const { say } = await saved(t, ['add birou-nou/mutare\nwhen: 13.01\n\nadd atlas/invoice\ntext: x\n\nalias atlas\nto: proiectul mare']);
  for (const name of ['birou nou', 'Birou  Nou', 'birou-nou', 'birou-nou/mutare']) assert.match(await say(`jarvis list ${name}`), /^Saved \(1\)\n- #1 birou-nou\/mutare [^\n]+\njarvis list #1 shows how the first one has changed\.$/, name);
  assert.match(await say('jarvis list proiectul mare'), /^Saved \(1\)\n- #2 atlas\/invoice /);
  assert.match(await say('jarvis list birou nou/mutare'), /^Saved \(1\)\n- #1 birou-nou\/mutare /);
  for (const text of ['jarvis list birou nou mutare acum', 'jarvis list the birou nou dates']) assert.match(await say(text), /^Birou nou: mutare\n/, text);
  assert.match(await say('jarvis list atlas', 'guest'), /^Only my admins can send that\./m);
  assert.match(await say('jarvis list birou nou', 'guest'), /^Birou nou: mutare\n/); // who cannot use the command asks
});

test('list: a version that is gone can be typed again from the history', async () => {
  const { store, say } = setup();
  const first = `when: fri 20.03.2026 14:00-16:00 (101, 102/1)
when: mon 23.03.2026 - wed 25.03.2026
when: week 13
when: tbd
where: Room 2
for: 101, 102/1
kind: deadline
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
  const [, shown] = /\n- [^:]+: added: ([\s\S]+)\n- [^:]+: removed from the answers$/.exec(await say('jarvis list #1', 'boss', { level: 'group' }));
  assert.equal(shown.replaceAll('; ', '\n'), first);
  store.close();
});

test('list: the history names the kind only when the other fields do not make it', async (t) => {
  const { say } = await saved(t, ['add a\nwhen: 14.01\n\nadd b\nkind: rule\nwhen: 14.01\n\nadd c\nurl: https://example.org\n\nadd d\nkind: deadline\ntext: x', 'update #1\nkind: deadline']);
  for (const [n, rest] of [[1, 'added: when: thu 14.01.2027\n- 22 December, by boss: changed: kind: deadline'], [2, 'added: when: thu 14.01.2027; kind: rule'], [3, 'added: url: https://example.org'], [4, 'added: kind: deadline; text: x']]) {
    assert.equal((await say(`jarvis list ${n}`)).split('\n').slice(1).join('\n'), `- 22 December, by boss: ${rest}`);
  }
});

test('list: the history says what an undo made true again, not what it took away', async (t) => {
  const { say, save } = await saved(t, ['add atlas/invoice\ntext: x\nwhere: Room 2']);
  for (const [change, back] of [
    ['retire #1', 'it is back in the answers'],
    ['cancel #1', 'it is no longer marked as cancelled'],
    ['update #1\nwhere: Room 3', 'again where: Room 2'],
    ['update #1\nnote: y', 'again without note'],
  ]) {
    await save(change);
    await say('jarvis undo');
    assert.equal((await say('jarvis list #1')).split('\n').at(-1), `- 22 December, by boss: taken back, so ${back}`, change);
  }
  await save('fix #1\ntext: x');
  assert.match(await say('jarvis list #1'), /: corrected: nothing changed$/);
});

test('list: a long list shows the newest', async () => {
  const { store, say } = setup();
  await say(`jarvis save\n${Array.from({ length: 25 }, (_, n) => `add s${n}/info\ntext: t${n}`).join('\n\n')}`);
  await say('jarvis yes');
  const out = await say('jarvis list');
  assert.match(out, /\nThe newest 20\. To see the rest, name one, such as jarvis list s0: s0, s1, s10, [^\n]+, s9\.$/);
  assert.match(out, /- #25 /);
  assert.doesNotMatch(out, /- #5 /);
  await say(`jarvis save\n${Array.from({ length: 25 }, (_, n) => `add atlas/task\ntext: t${n}`).join('\n\n')}`);
  await say('jarvis yes');
  const whole = (await say('jarvis list atlas')).split('\n'); // one subject is shown whole
  assert.deepEqual([whole.length, whole[0], whole.at(-1)], [27, 'Saved (25)', 'jarvis list #50 shows how the first one has changed.']);
  await say('jarvis ajutor');
  assert.match(await say('jarvis list'), /^Informații salvate \(50\)\n[\s\S]+\nCele mai noi 20\. Ca să vezi restul, spune un nume, de exemplu jarvis list atlas: atlas, s0, s1, /);
  store.close();
});

test('weeks: numbered after a confirmation, shown, and taken back', async () => {
  const { store, say } = setup();
  assert.match(await say('jarvis weeks'), /^The weeks are not numbered/);
  const preview = await say('jarvis weeks 05.10.2026 14 21.12-03.01');
  assert.equal(preview, `Number the weeks: week 1 starts on 5 October 2026, week 14 on 18 January 2027; breaks: 21 December 2026 - 3 January 2027\n\n${NOT_YET}`);
  assert.equal(store.kb.calendar().weeks.length, 0);
  assert.match(await say('jarvis yes'), /^Saved\. I numbered the weeks: week 1 starts on 5 October/);
  assert.match(await say('jarvis weeks'), /week 13 \(11-17 January/);

  await say('jarvis save\nadd atlas/review\nwhen: week 13-14\n\nadd atlas/visit\nwhen: week 12\nwhen: week 14\n\nadd atlas/plan\nwhen: week 12-13');
  await say('jarvis yes');
  const last = await say('jarvis weeks 05.10.2026 14 21.12-03.01 18.01-24.01'); // only week 14 moves
  assert.deepEqual(last.match(/^- .+? \(#\d\)/gm), ['- Atlas: review (#1)', '- Atlas: visit (#2)']);
  const moves = await say('jarvis weeks 22.02.2027 14'); // the entries of the old weeks move with them
  assert.match(moves, /\nThese move with them:\n- Atlas: review \(#1\): weeks 13-14 \(17-30 May 2027\) \(was: weeks 13-14 \(11-24 January 2027\)\)\n/);
  await say('jarvis yes');
  assert.match(await say('jarvis undo'), /^Took back the last save:\n- The weeks are numbered as before: week 1 starts on 5 October[^\n]+\n\nTo save it again, send:\njarvis weeks 22\.02\.2027 14$/);
  assert.equal(store.kb.calendar().weeks[12].monday, '2027-01-11');
  assert.deepEqual(store.kb.calendar().breaks, [{ from: '2026-12-21', to: '2027-01-03' }]);
  store.close();
});

test('weeks: the number of a week gives its days', async (t) => {
  const { say } = await saved(t, []);
  await say('jarvis weeks 05.10.2026 14 21.12-03.01');
  await say('jarvis yes');
  assert.equal(await say('jarvis weeks 13'), 'Week 13 (11-17 January 2027).');
  assert.match(await say('jarvis weeks 40'), /40/);
  await say('jarvis ajutor');
  assert.equal(await say('jarvis weeks 13'), 'Săptămâna 13 (11-17 ianuarie 2027).');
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
  assert.match(await say('jarvis help', 'guest'), /^I am Jarvis, a bot\./);
  assert.match(await say('jarvis nu stiu ce sa fac', 'guest'), /Nu am înțeles sau nu e nimic salvat despre asta/);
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
    assert.match(await say('jarvis unde e cheia de la depozit', who), /Nu am înțeles sau nu e nimic salvat despre asta/, who);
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
  assert.match(await say('jarvis da'), /^Salvat\. Am adăugat Atlas: invoice\./); // the confirmation is accepted in Romanian too
  for (const text of ['how do I send the atlas invoice?', 'ok', 'da']) assert.equal(await say(text, 'guest'), '', text);
  assert.match(await say('Jarvis, how do I send the atlas invoice?', 'guest'), /By email/);
  assert.match(await say('jarvis who waters the plants', 'guest'), /^I did not understand that, or nothing is saved about it\. jarvis help shows/);
  assert.match(await say('jarvis cine uda florile de la intrare', 'guest'), /^Nu am înțeles sau nu e nimic salvat despre asta\. jarvis ajutor arată/);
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
const NOT_YET_PLAIN = 'Nothing is saved yet. Send jarvis yes to save it (within 15 minutes), or jarvis no and what is wrong.';
const NOTHING = { kind: null, when: [], where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], to: [] };

test('plain words: become statements, are shown as a change, and wait for yes', async () => {
  const draft = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'Sent by *email*, see a_b.' }], questions: [] };
  const { ask, asked } = fakeModel(draft, draft);
  const { store, say } = setup({ ask });
  const SHOWN = 'New: Atlas: invoice\nText: Sent by *email*, see a_b.\nAtlas is a new name: nothing else is saved under it.';
  assert.equal(await say('jarvis save the atlas invoices are sent by email'), `${SHOWN}\n\n${NOT_YET_PLAIN}`);
  assert.equal(asked[0].prompt, 'the atlas invoices are sent by email');
  assert.equal(store.kb.heads().length, 0);
  assert.ok((await say('jarvis no')).endsWith('\njarvis save\nadd atlas/invoice\ntext: Sent by *email*, see a_b.')); // can be copied as it is
  await say('jarvis save the atlas invoices are sent by email');
  await say('jarvis yes');
  assert.equal(store.kb.heads()[0].text, 'Sent by *email*, see a_b.');
  store.close();
});

test('plain words: what Jarvis is not sure about comes first, and the last line says how to answer it', async () => {
  const add = (text) => ({ changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text }], questions: ['By *when*?', 'To whom?'] });
  const { ask } = fakeModel(add('Sent by email.'), add('Se trimit pe e-mail.'));
  const { store, say } = setup({ ask });
  assert.equal(await say('jarvis save the atlas invoices are sent by email'), [
    'Check this first:\n- By *when*?\n- To whom?',
    'New: Atlas: invoice\nText: Sent by email.\nAtlas is a new name: nothing else is saved under it.',
    'Nothing is saved yet. If this is right, send jarvis yes within 15 minutes. If not, say what is wrong after jarvis no, such as jarvis no, the workshop.',
  ].join('\n\n'));
  assert.ok((await say('jarvis save facturile atlas se trimit pe e-mail')).endsWith([
    '\nText: Se trimit pe e-mail.\nAtlas e un nume nou: încă nu e salvat nimic cu el.',
    'Am renunțat la schimbarea pe care nu o confirmaseși.\nÎncă nu am salvat nimic. Dacă e bine așa, trimite jarvis da în cel mult 15 minute. Dacă nu, spune ce e greșit după jarvis nu, de exemplu jarvis nu, atelierul.',
  ].join('\n\n')));
  assert.match(await say('jarvis da'), /^Salvat\. Am adăugat Atlas: invoice\./);
  store.close();
});

test('plain words: an entry with the same name is pointed out once, by the question', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const { ask } = fakeModel({ changes: [{ ...NOTHING, verb: 'add', target: 'atlas/meeting', when: [{ type: 'at', date: '2027-01-15', date_to: null, week_from: null, week_to: null, weekday: null, start: null, end: null, groups: [] }] }], questions: [] });
  const { store, say } = setup({ ask });
  const statement = 'jarvis save\nadd atlas/meeting\nwhen: 15.01.2027';
  await say('jarvis save\nadd atlas/meeting\nwhen: 01.06.2027');
  await say('jarvis yes');
  const typed = await say(statement);
  assert.match(typed, /\nThere is already Atlas: meeting \(#1\): [^\n]+ start with update #1 instead of add\.\n/);
  assert.doesNotMatch(typed, /Check this first/);
  const plain = await say('jarvis save new: an atlas meeting on 15 January 2027');
  assert.match(plain, /^Check this first:\n- There is already Atlas: meeting \(#1\)\. Is this another one\?\n\nNew: Atlas: meeting\nWhen: [^\n]+\n\n/);
  store.close();
});

test('plain words: `yes` never saves something older than the last answer', async () => {
  const first = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/meeting', text: 'on Friday' }], questions: [] };
  const { ask } = fakeModel(first, { changes: [], questions: ['Which meeting?'] }, first, { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/report', text: 'second' }], questions: [] });
  const { store, say } = setup({ ask });
  await say('jarvis save the meeting is on friday');
  assert.match(await say('jarvis save the report is due on monday'), /^I need to know this first:\n- Which meeting\?\n\nThe change you had not confirmed is dropped\.\nNothing is saved\. /);
  assert.match(await say('jarvis yes'), /^New: Atlas: meeting\n/); // the answer to the question, shown before anything is saved
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('jarvis save the report is second'), /The change you had not confirmed is dropped\./);
  assert.match(await say('jarvis yes'), /^Saved\. I added Atlas: report\./); // and it says which one
  store.close();
});

test('plain words: the same message sent again drops nothing', async () => {
  const draft = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/meeting', text: 'on Friday' }], questions: [] };
  const { ask } = fakeModel(draft, draft);
  const { store, say } = setup({ ask });
  const first = await say('jarvis save the meeting is on friday');
  assert.equal(await say('jarvis save the meeting is on friday'), first);
  store.close();
});

test('plain words: a question, a failure or a message without a change saves nothing, and each reply says so', async () => {
  const { ask } = fakeModel(...['Which meeting?', 'Care ședință?'].flatMap((question) => [{ changes: [], questions: [question] }, undefined, { changes: [], questions: [] }]));
  const { store, say } = setup({ ask });
  assert.equal(await say('jarvis save the meeting moves'), 'I need to know this first:\n- Which meeting?\n\nNothing is saved. Answer me, with my name first, or send the whole message again after jarvis save.');
  assert.equal(await say('jarvis save the meeting moves'), 'GitHub Copilot, which reads plain words for me, does not answer now, so nothing was saved. Try again later, or write it in the fixed form: jarvis help form shows it.');
  assert.equal(await say('jarvis save the weather is nice'), 'I found no change in your message, so nothing was saved. Try other words, or write it in the fixed form: jarvis help form shows it.');
  assert.equal(await say('jarvis save ședința se mută'), 'Am nevoie să știu întâi:\n- Care ședință?\n\nNu am salvat nimic. Răspunde-mi, cu numele meu la început, sau trimite tot mesajul din nou după jarvis save.');
  assert.equal(await say('jarvis save ședința se mută'), 'GitHub Copilot, care citește pentru mine cuvintele obișnuite, nu răspunde acum, așa că nu am salvat nimic. Încearcă mai târziu sau scrie în forma fixă: jarvis ajutor form o arată.');
  assert.equal(await say('jarvis save vremea e frumoasă'), 'Nu am găsit nicio schimbare în mesajul tău, așa că nu am salvat nimic. Încearcă alte cuvinte sau scrie în forma fixă: jarvis ajutor form o arată.');
  await say('jarvis da');
  assert.equal(store.kb.heads().length, 0);
  store.close();
});

test('plain words: a change that is not possible is shown with its lines, because nothing waits for "no"', async () => {
  const draft = { changes: [{ ...NOTHING, verb: 'retire', target: '#9' }], questions: ['Which *one*?'] };
  const { ask } = fakeModel(draft, { ...draft, questions: [] });
  const { store, say } = setup({ ask });
  const first = await say('jarvis save drop the meeting');
  assert.match(first, /^Check this first:\n- Which \*one\*\?\n\n[^\n][\s\S]*#9/);
  assert.ok(first.endsWith('\n\nTo correct it, change what is wrong in these lines and send them:\njarvis save\nretire #9'), first);
  assert.ok((await say('jarvis save renunță la ședință')).endsWith('\n\nCa să corectezi, schimbă ce e greșit în rândurile acestea și trimite-le:\njarvis save\nretire #9'));
  assert.equal(await say('jarvis nu'), 'Nu ai nimic de confirmat aici.');
  store.close();
});

test('plain words: a change that could mean another entry is shown after the question', async () => {
  const { ask } = fakeModel({ changes: [{ ...NOTHING, verb: 'update', target: '#2', where: 'Room 4' }], questions: [] });
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00\n\nadd Nova/Ședință\nwhen: every wed 10:00');
  await say('jarvis yes');
  assert.match(await say('jarvis save the meeting is in room 4'), /^Check this first:\n- There is also Atlas: meeting \(#1\)\. Did you mean Nova: Ședință \(#2\)\?\n\nChange: Nova: Ședință \(#2\)\nWhere: Room 4\n\nNothing is saved yet\. If this is right, /);
  store.close();
});

test('plain words: an answer that cannot be read is asked for once more', async () => {
  const bad = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', until: 'soon', text: 'x' }], questions: [] };
  const good = { changes: [{ ...NOTHING, verb: 'add', target: 'atlas/invoice', text: 'x' }], questions: [] };
  const { ask, asked } = fakeModel(bad, good, bad, bad, good);
  const { store, say } = setup({ ask });
  assert.match(await say('jarvis save the invoices'), /New: Atlas: invoice/);
  assert.match(await say('jarvis save the invoices'), /^I found no change in your message/);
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
  const preview = await say('jarvis save Bring balls to the antrenament too.');
  assert.match(preview, /\nText: Nu mai este nicio taxă\.\n {3}Aduceți și mingi\. \(was: Nu mai este nicio taxă\.\)\n/);
  assert.match(preview, /^Check this first:\n[\s\S]*- There is also Baschet: antrenament \(#2\)\. Did you mean Volei: antrenament \(#1\)\?\n/);
  store.close();
});

test('plain words: statements, the other forms and people who are not admins never reach the model', async () => {
  const { ask, asked } = fakeModel();
  const { store, say } = setup({ ask });
  await say('jarvis save\nadd atlas/invoice\ntext: x');
  for (const text of ['jarvis yes', 'jarvis list', 'jarvis weeks', 'jarvis undo', 'jarvis save cancel #7', 'jarvis when is the atlas meeting']) await say(text);
  assert.match(await say('jarvis save the meeting moves', 'guest'), /^Only my admins can change what I know/);
  assert.equal(asked.length, 0);
  store.close();
});

const NOT_READ = 'I cannot read plain words yet. How to switch that on: https://github.com/andreistoicescu74015/Jarvis/wiki/Running-Jarvis#plain-words-for-admins\nUntil then, write it in the fixed form: jarvis help form shows it.';

test('plain words: without a model, the owner is told how to switch them on, and an admin how to write it', async () => {
  const { store, say } = setup();
  for (const text of ['the meeting moves', 'Good morning,\n\nThe lift works again.\n\nProgram: 9-17\n- floor 1\n- floor 2']) {
    assert.equal(await say(`jarvis save ${text}`), `${NOT_READ} Nothing was saved.`);
  }
  await say('jarvis admin add ana');
  assert.equal(await say('jarvis save the meeting moves', 'ana'), 'I cannot read plain words here, because my owner has not switched that on. Write it in the fixed form: jarvis help form shows it. Nothing was saved.');
  assert.equal(await say('jarvis save ședința se mută', 'ana'), 'Aici nu pot citi cuvinte obișnuite, pentru că proprietarul meu nu a pornit asta. Scrie în forma fixă: jarvis ajutor form o arată. Nu am salvat nimic.');
  assert.match(await say('jarvis save ședința se mută'), /^Încă nu pot citi cuvinte obișnuite\. Cum pornești asta: https:.+\nPână atunci scrie în forma fixă: jarvis ajutor form o arată\. Nu am salvat nimic\.$/);
  store.close();
});

test('plain words: without a model, a statement that is not written right is told what is wrong with it', async () => {
  const { ask, asked } = fakeModel();
  const on = setup({ ask });
  const off = setup();
  await off.say('jarvis save\nadd Atlas/Report 2\ntext: x');
  await off.say('jarvis yes');
  const wrong = {
    'add atlas/meeting when: every fri 10:00': 'write each part on its own line: add atlas/meeting, when: every fri 10:00.',
    'move #1 when: 23.01': 'write each part on its own line: move #1, when: 23.01.',
    'cancel new office/move': 'nothing is saved under this name. jarvis list shows the names and the numbers.', // which is all there is
    'cancel Atlas/Report 3': 'nothing is saved under this name. jarvis list atlas shows the names and the numbers.',
    'delete #1': 'a change begins with add for something new, with update, move or fix for what is saved, ',
    'Atlas/Report 2\nwhen: 20.01': 'a change begins with add for something new, ',
    add: 'write after add what it is about, ',
  };
  for (const [text, said] of Object.entries(wrong)) {
    const reply = await off.say(`jarvis save ${text}`);
    assert.ok(reply.startsWith(`${NOT_READ}\nNothing was saved:\n- ${text.split('\n')[0]}: ${said}`), reply);
  }
  assert.match(await off.say('jarvis save retire Atlas/Report 2'), /^Remove from the answers: Atlas: Report 2 \(#1\)\n/);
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

test('save: a change sent back inside the block it was shown in, which starts with the command', async () => {
  const { store, say } = setup();
  for (const text of ['To correct it:\n```add atlas/invoice\ntext: x```', 'Send them:\n```jarvis save\nadd atlas/invoice\ntext: x```', 'jarvis save\nadd atlas/invoice\ntext: x']) {
    assert.match(await say(`jarvis save\n${text}`), /^New: Atlas: invoice\nText: x\n/, text);
  }
  store.close();
});

test('save: a change without `save` in front is not answered as a question', async () => {
  const { store, say } = setup();
  await say('jarvis save\nadd atlas/meeting\ntext: x');
  await say('jarvis yes');
  assert.match(await say('jarvis cancel atlas/meeting'), /^I changed nothing\. To save a change, write save after my name: jarvis save cancel atlas\/meeting\.$/);
  assert.match(await say('jarvis move atlas/meeting\nwhen: 20.01'), /: jarvis save move atlas\/meeting, with the other lines under it\.$/);
  assert.match(await say('jarvis cancel atlas/meeting', 'guest'), /^Only my admins can change what I know[^\n]+$/m);
  // `link` alone is what somebody writes who wants a link that is saved.
  assert.match(await say('jarvis link atlas'), /^Atlas: meeting\n/);
  assert.match(await say('jarvis link atlas\nto: orion'), /: jarvis save link atlas, with the other lines under it\.$/);
  store.close();
});
