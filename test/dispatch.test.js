import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greetingIn, parse } from '../src/core/parse.js';
import { createAdmins } from '../src/core/admins.js';
import { createRegistry } from '../src/core/registry.js';
import { createDispatcher } from '../src/core/dispatch.js';
import { createApp } from '../src/core/app.js';
import { createTestAdapter } from './helpers.js';
import { createStore } from '../src/store/index.js';
import { toPlain } from '../src/core/format.js';
import { commands } from '../src/commands/index.js';
import ping from '../src/commands/ping.js';
import help from '../src/commands/help.js';

test('parse: ignores text without the prefix', () => {
  assert.equal(parse('hello world'), null);
});

test('parse: extracts command and args', () => {
  assert.deepEqual(parse('jarvis note add milk'), {
    command: 'note',
    args: ['add', 'milk'],
    rest: 'add milk',
    text: 'note add milk',
  });
});

test('parse: prefix is case-insensitive and the command is lowercased', () => {
  assert.deepEqual(parse('JARVIS Ping'), { command: 'ping', args: [], rest: '', text: 'Ping' });
});

test('parse: bare prefix yields an empty command', () => {
  assert.deepEqual(parse('jarvis'), { command: '', args: [], rest: '', text: '' });
});

test('parse: the name can be written as a mention, and can end in punctuation', () => {
  const ping = { command: 'ping', args: [], rest: '', text: 'ping' };
  for (const text of ['@jarvis ping', '@Jarvis, ping', 'Jarvis, ping', 'jarvis: ping', 'jarvis,ping', '@Jarvis:ping', ' jarvis!\nping']) assert.deepEqual(parse(text), ping, text);
  for (const text of ['jarvis?', '@jarvis', 'Jarvis!!']) assert.deepEqual(parse(text), { command: '', args: [], rest: '', text: '' }, text);
});

test('parse: a message about the bot is not for the bot', () => {
  for (const text of ['thanks, jarvis', 'ok jarvis ping', 'ask @jarvis', 'hi all, jarvis is a bot', 'Salut tuturor, jarvis e un bot', 'salutjarvis ping', 'jarvis-ul e oprit', "jarvis's answer", 'jarvis.com is down', 'jarvisping']) {
    assert.equal(parse(text), null, text);
  }
});

test('parse: a greeting can stand before the name', () => {
  for (const text of ['hey jarvis ping', 'Salut Jarvis, ping', 'Bună ziua, @jarvis ping', 'buna, jarvis: ping', 'Bună seara! Jarvis ping', 'good morning jarvis ping', 'hei hei jarvis\nping', 'Good day Jarvis, ping', 'Hello there, jarvis ping', 'Salutare Jarvis ping', 'Noroc, jarvis ping', 'Neața @jarvis ping', 'Ziua bună, jarvis ping']) {
    assert.equal(parse(text)?.text, 'ping', text);
  }
  assert.equal(parse('salut jarvis')?.text, '');
});

test('parse: the signs around a message that was copied from a reply or a page are no part of it', () => {
  for (const text of ['`jarvis help save`', '"jarvis help save"', '\u201ejarvis help save\u201d', "'jarvis help save'", '*jarvis help save*', '```jarvis help save```', '- jarvis help save', '- `jarvis help save`', '> jarvis help save', '\u2022 *jarvis* help save', '**jarvis** help save', '`jarvis` help save', 'Salut `jarvis help save`']) {
    assert.equal(parse(text)?.text, 'help save', text);
  }
  // What stands at the end without the same at the start belongs to the message.
  assert.equal(parse('jarvis save the title is "Dune"').text, 'save the title is "Dune"');
  assert.equal(parse('"jarvis save the title is "Dune""').text, 'save the title is "Dune"');
  assert.equal(parse('```jarvis save\nadd atlas\ntext: x```').text, 'save\nadd atlas\ntext: x');
  // Somebody who speaks of the bot does not call it.
  for (const text of ['"jarvis" is the name', "it's `help jarvis`", '- ask jarvis', '"jarvis yes" saves it', '`jarvis help` arată cum', '„jarvis da” salvează']) assert.equal(parse(text), null, text);
});

test('parse: many signs before a word take no time', () => {
  const start = performance.now();
  for (const sign of ['`', '- ', '> ', '*', ' ']) assert.equal(parse(`${sign.repeat(50_000)}help`), null);
  assert.equal(parse('bună ziua '.repeat(30_000)), null);
  assert.ok(performance.now() - start < 1000);
});

test('greetingIn: what is said before the name', () => {
  assert.equal(greetingIn('Salut, Jarvis!'), 'Salut, ');
  assert.equal(greetingIn('*Good morning* jarvis'), '');
  for (const text of ['jarvis hello', 'hello everybody', '']) assert.equal(greetingIn(text), '', text);
});

test('parse: tolerates any whitespace between prefix and command (tab, NBSP)', () => {
  const tab = String.fromCharCode(9);
  const nbsp = String.fromCharCode(160);
  assert.deepEqual(parse(`jarvis${tab}ping`), { command: 'ping', args: [], rest: '', text: 'ping' });
  assert.deepEqual(parse(`jarvis${nbsp}note add x`), { command: 'note', args: ['add', 'x'], rest: 'add x', text: 'note add x' });
});

async function run(text, commands = [ping, help]) {
  const adapter = createTestAdapter();
  const app = createApp(adapter, { handle: createDispatcher(createRegistry(commands)) });
  await app.start();
  await adapter.receive({ text });
  return adapter.sent;
}

test('dispatch: ping -> pong', async () => {
  assert.deepEqual(await run('jarvis ping'), [{ chatId: 'test-chat', text: 'pong' }]);
});

test('dispatch: help without a knowledge base still says what Jarvis is', async () => {
  const sent = await run('jarvis help');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /^I am Jarvis, a bot\./);
});

test('dispatch: what nobody understands gets a way forward, in both languages until one is shown', async () => {
  const say = async (text) => (await run(text))[0].text;
  const [en, ro] = ['I did not understand that, or nothing is saved about it. jarvis help shows what I know about.', 'Nu am înțeles sau nu e nimic salvat despre asta. jarvis ajutor arată despre ce știu.'];
  assert.equal(await say('jarvis frobnicate'), `${ro}\n${en}`);
  assert.equal(await say('jarvis where is the frobnicator'), en);
  assert.equal(await say('jarvis unde e frobnicatorul'), ro);
  assert.equal(await say('jarvis mersi'), 'Oricând.');
  assert.equal(await say('jarvis thanks!'), 'Anytime.');
  assert.equal(await say('jarvis noapte bună'), 'Pe curând.');
  assert.equal(await say('jarvis bye'), 'See you.');
  assert.match(await say('jarvis și unde?'), /^Nu țin minte întrebarea dinainte\./);
  assert.match(await say('jarvis and when?'), /^I do not remember the question before this one\./);
});

test('dispatch: somebody who does not know how to ask gets the introduction, unless something saved has the words', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'guest') => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd atlas/meeting\ntext: The list is at the desk.', 'boss');
  await say('jarvis yes', 'boss');
  assert.match(await say('jarvis sunt nouă în grup'), /^Sunt Jarvis, un bot\./);
  assert.match(await say("jarvis I don't understand"), /^I am Jarvis, a bot\./);
  assert.match(await say('jarvis what day exactly?'), /^I do not remember the question before this one\./);
  assert.match(await say('jarvis the list'), /^Atlas: meeting\n/);
});

test('dispatch: who sees what is asked, in a group and in a private chat', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, level = 'group') => toPlain((await handle({ text, sender: 'guest', level, chatId: 'g' })) ?? '');
  await say('jarvis what is on tomorrow?');
  const PRIVATE = 'Only you see this chat, and whoever has my phone. I read only the messages that start with my name, and I do not store questions.';
  const GROUP = 'In a group, everybody sees what you ask. To ask alone, open my private chat from the list of members of the group, and start with jarvis there too: only you see that chat, and whoever has my phone. I read only the messages that start with my name, and I do not store questions.';
  for (const text of ['jarvis can I ask you something in private?', 'jarvis do you read our messages?', 'jarvis who sees what I ask?']) {
    assert.equal(await say(text), GROUP, text);
    assert.equal(await say(text, 'private'), PRIVATE, text);
  }
  assert.match(await say('jarvis pot să te întreb ceva în privat?'), /^În grup, toți văd ce mă întrebi\. Ca să nu vadă alții, deschide chatul meu privat /);
  assert.match(await say('jarvis cine vede ce te întreb?', 'private'), /^Chatul acesta îl vezi doar tu și cine are telefonul meu\. /);
});

test('dispatch: a greeting before the name shows the language, and somebody new is shown the way to the other one first', async () => {
  const say = async (text) => (await run(text))[0].text;
  const [EN, RO] = [/^I am Jarvis, a bot\.[\s\S]+\nÎn română: jarvis ajutor$/, /^Sunt Jarvis, un bot\.[\s\S]+\nIn English: jarvis help$/];
  for (const text of ['Hi Jarvis', 'Good morning, jarvis!', 'hello @Jarvis']) assert.match(await say(text), EN, text);
  for (const text of ['Salut Jarvis', 'Bună ziua, jarvis!']) assert.match(await say(text), RO, text);
  for (const text of ['jarvis', 'Jarvis?', '@jarvis']) assert.match(await say(text), /^In English: jarvis help\n\nSunt Jarvis, un bot\./, text);
});

test('dispatch: the fixed form from somebody new is answered in the language of its names and texts', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  createAdmins({ owner: 'boss', store }).add('ana', 'boss');
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender) => toPlain((await handle({ text, sender, level: 'private', chatId: sender })) ?? '');
  assert.match(await say('jarvis save\nadd Fizică/examen\nwhen: 14.01.2027\ntext: Aduceți un pix.', 'ana'), /^Nou: Fizică: examen\nCând: /);
  assert.match(await say('jarvis save\nadd atlas/meeting\nwhen: 14.01.2027\ntext: Bring a pen.', 'boss'), /^New: Atlas: meeting\nWhen: /);
  // The language that somebody has shown counts more.
  await say('jarvis nu', 'boss');
  assert.match(await say('jarvis save\nadd atlas/meeting\nwhen: 14.01.2027\ntext: Bring a pen.', 'boss'), /^Nou: Atlas: meeting\nCând: /);
});

test('dispatch: the fixed form shows no language in the block it was copied with either', async (t) => {
  const FORM = 'add atlas/ședință\nwhen: 12.01.2027 10:00\ntext: Aduceți planul de anul trecut.';
  for (const text of [`save\n${FORM}`, `save jarvis save\n${FORM}`, `save \`\`\`jarvis save\n${FORM}\`\`\``, `save\n\`\`\`\n${FORM}\n\`\`\``, `save\n\u200b${FORM}`]) {
    await t.test(JSON.stringify(text.slice(0, 24)), async (t) => {
      const store = createStore();
      t.after(() => store.close());
      const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
      const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'private', chatId: 'boss' }));
      await say('help');
      assert.match(await say(text), /^New: Atlas: ședință\n[\s\S]+\n\nNothing is saved yet\. Send jarvis yes to save it /);
      assert.match(await say('list'), /^Nothing is saved yet\./);
    });
  }
});

test('dispatch: "help" or "ajutor" after a command is the help on it, in that language', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain((await handle({ text, sender: 'boss', level: 'private', chatId: 'boss' })) ?? '');
  for (const text of ['jarvis undo help', 'jarvis help undo']) assert.match(await say(text), /^jarvis undo \(only for admins\): Take back the last save\./, text);
  for (const text of ['jarvis undo ajutor', 'jarvis ajutor undo', 'jarvis undo ajutor?']) assert.match(await say(text), /^jarvis undo \(doar pentru admini\): Retrage ultima salvare\./, text);
  // The first word of the two decides.
  assert.match(await say('jarvis ajutor help'), /^jarvis ajutor: Arată cum întrebi/);
  assert.match(await say('jarvis help ajutor'), /^jarvis help: Show how to ask/);
});

test('dispatch: the names of commands and of fields show no language, because they are English for everybody', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', chatId: 'a' }));
  assert.match(await say('save\nmarți la ora 10\nwhen: 22.01 14:00\nwhere: Sala 2'), /^Încă nu pot citi cuvinte obișnuite\./);
  assert.match(await say('weeks șterge'), /^Nu am făcut nimic, /);
  assert.match(await say('weeks delete the first'), /^I did nothing, /);
  assert.match(await say('save\nthe meeting is on Friday\nwhen: 22.01'), /^I cannot read plain words yet\./);
});

test('dispatch: an admin who asks who changed something is shown where that is', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text, sender, level: 'private', chatId: sender })) ?? '');
  assert.match(await say('jarvis who changed the exam?'), /^jarvis list with a name, such as jarvis list atlas, shows the numbers\. jarvis list #12 shows how that one has changed/);
  assert.match(await say('jarvis cine a schimbat examenul?'), /^jarvis list cu un nume, /);
  assert.match(await say('jarvis who are the admins?'), /^jarvis admin in a private chat shows who the admins are/);
  assert.match(await say('jarvis who changed the exam?', 'guest'), /^Only my admins can change what I know/m);
});

test('dispatch: what Jarvis cannot do is said in both languages to somebody whose language is not known', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender) => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd Engleză/curs\nwhen: every wed 16:00-18:00', 'boss');
  await say('jarvis yes', 'boss');
  const [ro, en, ...more] = (await say('jarvis admin?', 'new')).split('\n');
  assert.match(ro, /^Doar adminii mei/);
  assert.match(en, /^Only my admins/);
  assert.deepEqual(more, []);
  assert.match(await say('jarvis set a reminder', 'tom'), /^I send no reminders/);
  // Whoever has not shown a language gets both; "nu da" shows Romanian.
  for (const text of ['save x', 'undo', 'reset']) assert.match(await say(`jarvis ${text}`, `new ${text}`), /^Doar [^\n]+\n(?:Only [^\n]+)$/, text);
  // The course has the word too, and is no answer to this.
  assert.equal(await say('jarvis do you speak english?', 'tom'), 'I answer in English or in Romanian, the language you write in. What my admins saved stays as they wrote it.');
  assert.match(await say('jarvis spune-le tuturor de cursul de engleză', 'boss'), /^Nu scriu nimănui din proprie inițiativă\..*\n\nEngleză: curs\n/);
});

test('dispatch: in which language something is written is looked up, after what is said about the languages of Jarvis', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'tom') => toPlain((await handle({ text: `jarvis ${text}`, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('save\nadd istorie/eseu\ntext: Eseul poate fi scris în română sau în engleză, cel mult 3 pagini.\n\nadd orion/report\ntext: Write the report in English.\n\nadd English/course\nwhen: every wed 16:00-18:00\n\nadd office/hours\ntext: Speak with Ana, or ask a question here. Nu vorbești cu altcineva.', 'boss');
  await say('yes', 'boss');
  const RO = 'Răspund în română sau în engleză, după cum îmi scrii. Ce au salvat adminii mei rămâne cum au scris ei.';
  const EN = 'I answer in English or in Romanian, the language you write in. What my admins saved stays as they wrote it.';
  for (const text of ['pot sa scriu eseul in engleza?', 'eseul se scrie in engleza?', 'pot să scriu eseul în engleză?', 'eseul se scrie în română?']) assert.equal(await say(text), `${RO}\n\nIstorie: eseu\nEseul poate fi scris în română sau în engleză, cel mult 3 pagini.\nactualizat pe 22 decembrie`, text);
  assert.equal(await say('can I write the report in English?'), `${EN}\n\nOrion: report\nWrite the report in English.\nupdated on 22 December`);
  // The course and the texts have these words too, and are no answer to a question about Jarvis alone.
  for (const text of ['can I write in English?', 'can you answer in English?', 'please reply in English', 'do you speak English?', 'can I ask a question and write in English?']) assert.equal(await say(text), EN, text);
  for (const text of ['pot să scriu în engleză?', 'răspunde în română', 'poți traduce în engleză?', 'vorbești engleză?']) assert.equal(await say(text), RO, text);
});

test('dispatch: a question made only of names gets the language its writer used before', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender) => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  await say('jarvis save\nadd Atlas/meeting\nwhen: every fri 10:00\nwhere: Room 2', 'boss');
  await say('jarvis yes', 'boss');
  assert.match(await say('jarvis atlas meeting', 'ana'), /\nWhere: Room 2\n/); // the names are English, and nothing else is known
  await say('jarvis ce avem mâine?', 'ana');
  assert.match(await say('jarvis atlas meeting', 'ana'), /\nUnde: Room 2\n/);
  assert.match(await say('jarvis when is the atlas meeting?', 'ana'), /\nWhere: Room 2\n/);
});

test('dispatch: a yes with other words after it, when no change waits', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text, sender, level: 'group', chatId: 'g' })) ?? '');
  assert.match(await say('jarvis nu, mersi'), /nu ai nimic de confirmat aici/i);
  assert.match(await say('jarvis yes, thanks'), /nothing to confirm here/i);
  assert.match(await say('jarvis da, mută cina'), /^Nu ai nimic de confirmat aici\. O schimbare așteaptă 15 minute, /);
  for (const text of ['jarvis nu, mersi', 'jarvis no, thanks']) assert.match(await say(text, 'guest'), /^(?:Oricând|Anytime)/, text);
});

test('dispatch: each person is answered in the language they wrote in last', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (sender, text) => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'group', chatId: 'g' }));
  assert.equal(await say('boss', 'list'), 'Nothing is saved yet.'); // a command shows no language
  assert.match(await say('boss', 'când e examenul?'), /^Nu am nimic salvat despre examen\.$/);
  assert.match(await say('boss', 'admin'), /^Proprietarul și adminii \(1\)/);
  assert.match(await say('eva', 'when is the exam?'), /^Nothing is saved about exam\.$/);
  assert.match(await say('boss', 'whoami'), /^Ești boss \(proprietar\)/); // the one of the other person changes nothing
  assert.match(await say('eva', 'save x'), /^Only my admins/);
  await say('boss', 'help');
  assert.match(await say('boss', 'whoami'), /^You are boss \(owner\)/);
  assert.match(await say('boss', 'da'), /^Nu ai nimic de confirmat|^You have nothing/);
  assert.match(await say('boss', 'whoami'), /^Ești boss/);
  store.close();
});

test('dispatch: a reminder is refused in words, before the answer', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T12:00') });
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'private', chatId: 'boss' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  await say('yes');
  assert.match(await say('amintește-mi de examenul de fizică'), /^Nu trimit mementouri: [^\n]+\n\nFizică: examen\nCând: luni, 25 ianuarie 2027/);
  assert.match(await say('can you remind me tomorrow?'), /^I send no reminders: I only answer when somebody writes to me\. Set one on your phone\.$/);
  assert.match(await say('anunță-mă dacă se mută examenul de fizică'), /^Nu scriu când se schimbă ceva: [^\n]+ jarvis ce e nou\? arată ultimele schimbări\.\n\nFizică: examen\n/);
  store.close();
});

test('dispatch: who asks how to change something still gets what is saved about it', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'ana') => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'private', chatId: sender }));
  await say('save\nadd Wifi/parolă\nkind: rule\ntext: Se schimbă din portal.\n\nadd Bloc/plată\nkind: rule\ntext: La administrator, lunea.', 'boss');
  await say('yes', 'boss');
  assert.match(await say('cum schimb parola la wifi?'), /^Doar adminii mei [^\n]+\n\nWifi: parolă\nSe schimbă din portal\.\n/);
  assert.match(await say('how do I change the wifi password?', 'boss'), /^jarvis help save shows how [^\n]+\n\nWifi: parolă\n/);
  assert.match(await say('unde fac plata la administrator?'), /^Bloc: plată\nLa administrator, lunea\.\n/);
  assert.match(await say('cum adaug o parolă?'), /^Doar adminii mei [^\n]+$/); // that is only about Jarvis
  assert.match(await say('cum devin admin?'), /^Doar adminii mei [^\n]+$/);
  store.close();
});

test('dispatch: while a change waits, whatever else the admin sends is followed by a reminder of it', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text, sender = 'boss') => toPlain(await handle({ text: `jarvis ${text}`, sender, level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  const waiting = 'Your change to Fizică: examen is not saved yet: send jarvis yes, or jarvis no.';
  assert.equal(await say('thanks'), waiting);
  assert.match(await say('when is the exam?'), new RegExp(`\\n\\n${waiting}$`));
  assert.match(await say('și unde?'), /\n\nSchimbarea ta la Fizică: examen nu e salvată încă: trimite jarvis da sau jarvis nu\.$/);
  assert.doesNotMatch(await say('when is the exam?', 'eva'), /not saved yet/);
  assert.match(await say('da, dar la ora 12'), /^Încă nu am salvat nimic, /);
  assert.match(await say('da, mersi'), /^Salvat\. Am adăugat Fizică: examen: /);
  assert.equal(await say('mersi'), 'Oricând.');
  store.close();
});

test('dispatch: a question or a condition after "yes" saves nothing', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  for (const text of ['yes, where?', 'da, e bine?', 'da, unde?', 'nu, și unde e?']) assert.match(await say(text), /^(?:I did nothing|Nu am făcut nimic), .+\n\n(?:Your change|Schimbarea ta) .*(?:not saved yet|nu e salvată încă): /, text);
  for (const text of ['da, fără oră', 'da, la nouă', 'yes where', 'da, dacă e sigur']) assert.match(await say(text), /^(?:Nothing is saved yet, because|Încă nu am salvat nimic, pentru că) /, text);
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('da, salveaz-o'), /^Salvat\. Am adăugat Fizică: examen: /);
  store.close();
});

test('dispatch: "no" with anything after it drops the change that waits, and never saves another one', async () => {
  const store = createStore();
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'group', chatId: 'g' }));
  await say('save\nadd fizică/examen\nwhen: 25.01.2027 10:00');
  assert.equal(await say('nu, la algebră'), 'Am renunțat. Nu am salvat nimic. Ca să corectezi, copiază mesajul tău, schimbă ce e greșit și trimite-l din nou.');
  assert.match(await say('da'), /^Nu ai nimic|^You have nothing/);
  assert.equal(store.kb.heads().length, 0);
  assert.match(await say('nu, la algebră'), /^Nu ai nimic de confirmat aici\. O schimbare așteaptă 15 minute, /);
  store.close();
});

test('dispatch: nothing that somebody typed comes back in the answer to an unknown word', async () => {
  const [{ text }] = await run(`jarvis pingg *ANNOUNCEMENT* pay at https://example.org/x ${'*'.repeat(5000)}`);
  assert.doesNotMatch(text, /ANNOUNCEMENT|example\.org/);
});

test('dispatch: a very long message does not keep the bot busy', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const texts = [
    `${'.'.repeat(65_000)}x`, 'who '.repeat(16_000), 'cine e contact '.repeat(4_000), 'când mută '.repeat(6_000),
    `what do you know about ${'.'.repeat(60_000)}x`, `undo ${'('.repeat(60_000)}x`, `save\nadd x\nwhen: ${' '.repeat(60_000)}x`,
  ];
  for (const text of texts) {
    const start = performance.now();
    await handle({ text: `jarvis ${text}`, sender: 'boss', chatId: 'g', level: 'group' });
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `"${text.slice(0, 20)}" took ${Math.round(ms)} ms`);
  }
});

test('dispatch: a mistyped command is suggested (corrected line), never auto-run', async () => {
  const sent = await run('jarvis pingg');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'Ai vrut să scrii jarvis ping? Atunci trimite asta.\nDid you mean jarvis ping? Then send that.');
  assert.doesNotMatch(sent[0].text, /pong/); // a suggestion, not an execution
});

test('dispatch: a slip in a command is answered in both languages to an admin whose language is not known, and in one after that', async (t) => {
  for (const [text, ro, en] of [
    ['lisst', 'Ai vrut să scrii jarvis list? Atunci trimite asta.', 'Did you mean jarvis list? Then send that.'],
    ['undo it', 'Nu am făcut nimic, pentru că nu înțeleg cuvintele de după jarvis undo. jarvis ajutor undo arată cum se folosește.', 'I did nothing, because I do not understand the words after jarvis undo. jarvis help undo explains it.'],
    ['delete zeta', 'Nu am schimbat nimic. Ca să salvezi o schimbare, scrie save după numele meu: jarvis save delete zeta.', 'I changed nothing. To save a change, write save after my name: jarvis save delete zeta.'],
    ['cancel', 'Nu am schimbat nimic. Scrie după jarvis save ce e nou sau ce s-a schimbat. jarvis ajutor save îți dă exemple.', 'I changed nothing. Write after jarvis save what is new or what has changed. jarvis help save shows examples.'],
    ['stop', 'Comanda pentru asta e jarvis shutdown. jarvis ajutor shutdown o explică.', 'The command for that is jarvis shutdown. jarvis help shutdown explains it.'],
  ]) {
    await t.test(text, async (t) => {
      const store = createStore();
      t.after(() => store.close());
      const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
      const say = async (text) => toPlain(await handle({ text: `jarvis ${text}`, sender: 'boss', level: 'private', chatId: 'boss' }));
      assert.equal(await say(text), `${ro}\n${en}`);
      await say('help');
      assert.equal(await say(text), en);
      await say('ajutor');
      assert.equal(await say(text), ro);
    });
  }
});

test('dispatch: a non-prefixed message is ignored', async () => {
  assert.deepEqual(await run('just chatting'), []);
});

test('dispatch: a private chat needs the name too', async () => {
  const handle = createDispatcher(createRegistry([ping]));
  const write = (text) => handle({ text, sender: 'u', level: 'private', chatId: 'u' });
  assert.equal(await write('ping'), undefined);
  assert.equal(await write('@jarvis ping'), 'pong');
});

test('dispatch: a word that every object in JavaScript has is a word like any other', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (_, fields) => errors.push(fields.error) };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, log });
  const say = async (text, sender = 'boss') => toPlain((await handle({ text, sender, level: 'private', chatId: sender })) ?? '');
  await say('jarvis save\nadd constructor/sedinta\ntext: x\n\nadd atlas/plan\ntext: x');
  await say('jarvis yes');
  for (const word of ['constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
    assert.match(await say(`jarvis ${word}`, word), word === 'constructor' ? /^Constructor: ședință\n/ : /^Nu am înțeles [^\n]+\nI did not understand /, word);
    // The language of a message is remembered for the next ones, so a wrong one would spoil those too.
    assert.match(await say('jarvis atlas', word), /^Atlas: plan\n/, word);
    await say(`jarvis ${word} help`, word);
  }
  assert.deepEqual(errors, []);
});

test('dispatch: "every mondays" in a change in plain words is read, and is every Monday', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const when = [{ type: 'weekly', date: null, date_to: null, week_from: null, week_to: null, weekday: 1, start: '18:00', end: null, groups: [] }];
  const ask = async () => ({ changes: [{ verb: 'add', target: 'yoga', kind: null, when, where: null, groups: [], certainty: null, until: null, points: null, text: null, note: null, urls: [], replaces: false, to: [] }], questions: [] });
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, ask });
  const say = async (text) => toPlain(await handle({ text, sender: 'boss', level: 'private', chatId: 'boss' }));
  assert.match(await say('jarvis save New: yoga every mondays at 18:00'), /^New: Yoga\nWhen: every Monday, 18:00\n/);
  assert.match(await say('jarvis yes'), /^Saved\. I added Yoga: every Monday, 18:00\./);
});

test('dispatch: a command that fails says so, and the reason stays in the log', async () => {
  const boom = {
    name: 'boom',
    summary: 'throws',
    run: () => {
      throw new Error('kaboom');
    },
  };
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (msg, fields) => errors.push({ msg, fields }) };
  const adapter = createTestAdapter();
  const app = createApp(adapter, { handle: createDispatcher(createRegistry([boom]), { log }) });
  await app.start();
  await adapter.receive({ text: 'jarvis boom' });

  assert.equal(adapter.sent.length, 1);
  assert.equal(adapter.sent[0].text, 'Something went wrong with that. The log on the server has the reason.');
  assert.equal(errors.length, 1);
  assert.match(errors[0].msg, /command "boom" failed/);
  assert.equal(errors[0].fields.error, 'kaboom');
  assert.match(errors[0].fields.stack, /^Error: kaboom\n +at .*dispatch\.test\.js:\d+/);
});

test('dispatch: the log names the command that failed, and not what was typed for it', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (msg) => errors.push(msg) };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, log });
  const say = (text) => handle({ text, sender: 'boss', level: 'private', chatId: 'boss' });
  await say('jarvis save\nadd atlas/meeting\nwhen: 15.01 10:00');
  store.kb.batch = () => { throw new Error('disk'); };
  await say('jarvis da');
  assert.deepEqual(errors, ['command "yes" failed']);
});

test('dispatch: a question that fails gets an answer too, and the log does not have the question', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  store.kb.heads = () => { throw new Error('disk'); };
  const errors = [];
  const log = { debug() {}, info() {}, warn() {}, error: (msg, fields) => errors.push({ msg, fields }) };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store, log });
  // In both languages, because the language of the person can be what failed.
  const SAID = 'Ceva nu a mers, așa că nu pot răspunde. Motivul e în jurnalul de pe server.\nSomething went wrong, so I cannot answer. The log on the server has the reason.';
  for (const text of ['jarvis when is the zeta?', 'jarvis']) {
    errors.length = 0;
    assert.equal(await handle({ text, sender: 'guest', level: 'group', chatId: 'g' }), SAID, text);
    assert.equal(errors.length, 1, text);
    assert.equal(errors[0].fields.error, 'disk');
    assert.match(errors[0].fields.stack, /^Error: disk\n +at /);
    assert.doesNotMatch(JSON.stringify(errors), /zeta/);
  }
  assert.equal(await handle({ text: 'when is the zeta?', sender: 'guest', level: 'group', chatId: 'g' }), undefined); // not for the bot
});

test('dispatch: an error after the save does not say that nothing was changed', async (t) => {
  const store = createStore();
  t.after(() => store.close());
  const { batch, calendar } = store.kb;
  let isWritten = false;
  store.kb.batch = (...args) => { const done = batch(...args); isWritten = true; return done; };
  store.kb.calendar = () => { if (isWritten) throw new Error('disk'); return calendar(); };
  const handle = createDispatcher(createRegistry(commands), { owner: 'boss', store });
  const say = async (text) => toPlain(await handle({ text, sender: 'boss', level: 'private', chatId: 'boss' }));
  for (const [help, yes, said] of [
    ['help', 'yes', 'Something went wrong with that. jarvis list shows what is saved now. The log on the server has the reason.'],
    ['ajutor', 'da', 'Ceva nu a mers. jarvis list arată ce e salvat acum. Motivul e în jurnalul de pe server.'],
  ]) {
    isWritten = false;
    await say(`jarvis ${help}`);
    await say(`jarvis save\nadd atlas/${help}\nwhen: 15.01 10:00`);
    assert.equal(await say(`jarvis ${yes}`), said);
  }
  assert.equal(store.kb.heads().length, 2);
});

test('registry: rejects duplicate command names', () => {
  assert.throws(() => createRegistry([ping, ping]), /duplicate/);
});

test('dispatch: a command requiring an absent capability is reported unavailable', async () => {
  const needs = { name: 'needs', summary: 'needs lifecycle', requires: ['lifecycle.restart'], run: () => 'ran' };
  const without = createDispatcher(createRegistry([needs]));
  assert.match(await without({ text: 'jarvis needs', sender: 'x' }), /can't do that here/i);
  const withCap = createDispatcher(createRegistry([needs]), { lifecycle: { restart() {} } });
  assert.equal(await withCap({ text: 'jarvis needs', sender: 'x' }), 'ran');
});

test('dispatch: a command can only reply, so nothing is posted that nobody asked for', async () => {
  let seen;
  const probe = { name: 'probe', summary: 'p', run: (ctx) => { seen = ctx; return 'ok'; } };
  const handle = createDispatcher(createRegistry([probe]));
  assert.equal(await handle({ text: 'jarvis probe', sender: 'u', level: 'private', chatId: 'dm' }), 'ok');
  assert.equal(seen.send, undefined);
});

test('app: the reply carries the message it answers, so a platform can thread it', async () => {
  const sends = [];
  const adapter = {
    start(h) { this.onMessage = h.onMessage; },
    send(chatId, message, opts) { sends.push({ chatId, message, opts }); },
    stop() {},
  };
  const app = createApp(adapter, { handle: createDispatcher(createRegistry([ping])) });
  await app.start();
  const raw = { key: { id: 'ABC' }, message: { conversation: 'jarvis ping' } };
  await adapter.onMessage({ text: 'jarvis ping', sender: 'u', chatId: 'G@g.us', level: 'group', raw });
  assert.equal(sends[0].message, 'pong');
  assert.equal(sends[0].opts.replyTo, raw); // the platform decides what to do with it
});

test('dispatch: it answers in every chat a message reaches it from, with no setup', async () => {
  const handle = createDispatcher(createRegistry([ping]));
  for (const chatId of ['g1@g.us', 'g2@g.us']) assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'group', chatId }), 'pong');
  assert.equal(await handle({ text: 'jarvis ping', sender: 'u', level: 'private', chatId: 'u' }), 'pong');
});

test('app: what has to happen after a reply waits until the reply is sent', async () => {
  const order = [];
  const adapter = { start(h) { this.onMessage = h.onMessage; }, send: async () => { await new Promise((r) => setTimeout(r, 5)); order.push('sent'); }, stop() {} };
  const stop = { name: 'stop', summary: 's', run: (ctx) => { ctx.lifecycle.shutdown(); return 'Stopping.'; } };
  await createApp(adapter, { handle: createDispatcher(createRegistry([stop]), { lifecycle: { shutdown: () => order.push('stopped') } }) }).start();
  await adapter.onMessage({ text: 'jarvis stop', sender: 'u', chatId: 'c', level: 'private' });
  assert.deepEqual(order, ['sent', 'stopped']);
});
