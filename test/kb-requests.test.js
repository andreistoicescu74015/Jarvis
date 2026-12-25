import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAgreement, isRefusal, requestIn, withoutLanguage } from '../src/kb/requests.js';

const all = (kind, isAdmin, texts) => {
  for (const text of texts) assert.equal(requestIn(text, isAdmin), kind, text);
};

test('requestIn: a reminder', () => {
  all('reminder', false, [
    'remind me about the exam', 'can you send me a reminder tomorrow?', 'amintește-mi de examen', 'poți să-mi amintești mâine?',
    'reamintește-mi de temă', 'mă anunți? adu-mi aminte de ședință', 'pune un memento pentru vineri', 'să mă anunți cu o zi înainte', 'notify me before the exam',
    'send me a message before the exam', 'let me know if I have an exam tomorrow', 'trimite-mi un mesaj înainte de examen', 'dă-mi mesaj cu o zi înainte', 'să-mi dai notificare înainte de examen',
    'poți să îmi dai un mesaj pe 24 ianuarie?', 'pune-mi o alarmă pentru examen', "don't let me forget the exam", 'să nu mă lași să uit de examen',
  ]);
  all(undefined, false, ['trebuie să mă programez cu o zi înainte la secretariat?', 'să mă prezint cu 15 minute înainte de examen?']);
});

test('requestIn: to hear about a change when it comes', () => {
  all('watch', false, [
    'tell me when the exam date changes', 'notify me when it moves', 'let me know if it moves', 'notify me when the date is confirmed', 'text me if there is anything new',
    'să mă anunți când se schimbă', 'anunță-mă dacă se mută examenul', 'poți să-mi dai un semn când se schimbă?', 'spune-mi când se confirmă data', 'zi-mi dacă apare ceva nou',
  ]);
  for (const isAdmin of [false, true]) all(undefined, isAdmin, ['tell me when the exam is', 'spune-mi când s-a mutat ședința', 'spune-mi dacă examenul e luni', 'show me what is cancelled']);
});

test('requestIn: to tell others', () => {
  all('tell', true, [
    'tell the group', 'tell everybody about the exam', 'remind everybody about the physics exam', 'do you tell the group about it?', 'did the group get a message?', 'will they be notified?',
    'cine anunta grupul?', 'who will tell the students?', // "who" and "cine" ask what the answer says: Jarvis tells nobody
    // Jarvis itself is asked, in a question that begins with a preposition.
    'la ce oră anunți grupa?', 'at what time do you tell the group?', 'pentru ce le scrii celorlalți?', 'pe ce dată trimiți mesaj grupului?',
    'la ce ora vei anunta grupa?', 'la ce ora poti anunta colegii?', 'la ce ora ai anuntat grupa?', 'at what time are you going to tell the group?',
    'la ce oră puteți anunța grupa?', 'la ce oră veți anunța grupa?', 'la ce oră ați anunțat grupa?', 'la ce oră anunțați grupa?', 'at what time were you going to tell the group?',
    'la ce oră ne anunți pe grup?', 'la ce oră ne puteți anunța pe grup?',
    'please let everyone know', 'anunță grupul', 'spune-le tuturor de examen', 'scrie pe grup că s-a mutat', 'amintește-le tuturor', 'poți să trimiți pe grup?', 'i-ai anunțat pe toți?',
  ]);
});

test('requestIn: whether it speaks a language', () => {
  all('language', false, [
    'do you speak English?', 'do you understand Romanian?', 'can you answer in English?', 'in English, please', 'english please', 'vorbești română?', 'știi engleză?', 'poți să-mi răspunzi în engleză?', 'spune-mi în română te rog',
  ]);
});

test('withoutLanguage: what a question about a language names besides it, as it was typed', () => {
  const left = (text) => withoutLanguage(text).split(/\s+/).filter(Boolean).join(' ');
  for (const [text, rest] of [
    ['pot să scriu eseul în engleză?', 'pot să eseul în ?'], ['Eseul se scrie în Română?', 'Eseul se în ?'], ['eseul se scrie in romana', 'eseul se in'], ['Ra\u0306spunde i\u0302n româneşte', 'i\u0302n'],
    ['can I write the IT report in English?', 'can I the IT report in ?'], ['the writer says Englishman', 'the writer says Englishman'],
  ]) assert.equal(left(text), rest, text);
});

test('requestIn: a change without the word save, from anybody', () => {
  all('change', false, [
    'mută examenul pe 12 ianuarie', 'adaugă o vizită pe 27', 'New: a visit on 27 January', 'nou: vizită pe 27 ianuarie', 'anulează ședința', 'cancel the meeting',
    'change the room to 7', 'șterge atlas', 'ora e greșită', 'the date is wrong', 'data examenului e greșită?', 'nu e corect ce scrie la fizică',
    'nu e bună sala la examen, profa a zis 312', 'the exam is not in Room 3 but in Room 5', 'the exam is in Room 5, please correct it',
  ]);
  all(undefined, false, ['is it correct that the exam is on Monday?']);
});

test('requestIn: what an admin tells is a change, and from anybody else a doubt about what is saved', () => {
  const told = ['examenul se mută pe 12 ianuarie', 'ședința s-a mutat în sala 7', 'the meeting is now in Room 2', 'the exam moves to Friday', 'nu mai avem curs vineri', 'laboratorul nu se mai ține'];
  all('change', true, told);
  all('doubt', false, told);
  all('doubt', false, ['sala nu e 310', 'the exam is not in Room 2', "it isn't on Friday", 'profesorul nu mai e acolo']);
  all(undefined, false, ['nu e examenul luni?', 'is the exam not in Room 2?', 'de ce nu e examenul luni', 'which exams are not confirmed', 'ce nu e confirmat']);
});

test('requestIn: how something is changed', () => {
  all('add', true, ['cum salvez ceva?', 'cum adaug un examen']);
  all('how', true, ['how do I change the room?', 'how can I cancel something', 'și cum corectez data?']);
  all(undefined, true, ['cum ajung la bibliotecă?', 'how long is the exam?', 'how many points is the project?']);
});

test('requestIn: who can change something', () => {
  all('who', false, ['cine e adminul?', 'cine sunt adminii', 'who is the admin?', 'cui îi scriu ca să modific?', 'who can change this?', 'admin', 'admini?', 'cine a salvat asta?', 'how can I contact an admin?', 'contact', 'who is the owner?', 'cine e responsabil?', 'who can I ask?', 'pe cine întreb?', 'who do I write to if it is wrong? an admin?']);
  all('change', true, ['add the admin meeting on Friday', 'mută ședința cu adminii pe vineri']);
});

test('requestIn: how somebody becomes an admin', () => {
  all('role', true, ['make Ana an admin', 'cum fac pe cineva admin?', 'fă-o admin pe Ana', 'adaug-o pe Ana ca admin', 'how do I become an admin?', 'cum pot să fiu admin?', 'add admin +40 712 345 678', 'remove Dana as admin', 'scoate-l pe Dan de la admin']);
  for (const text of ['who is the admin?', 'admin', 'add the admin meeting on Friday', 'when does the admin come?']) assert.notEqual(requestIn(text, true), 'role', text);
});

test('requestIn: who sees what is asked', () => {
  all('privacy', false, [
    'cine vede ce te întreb?', 'cine îmi citește mesajele?', 'vezi ce scriem pe grup?', 'citești tot ce scriem?', 'păstrezi întrebările mele?', 'who can see my questions?', 'who sees what I ask?', 'do you read our messages?',
    'do you store what I ask?', 'can you see the chat?', 'can the group see this?', 'how can I ask you without the group seeing it?', 'cum fac să nu vadă grupul ce te întreb?', 'văd toți ce te întreb?',
  ]);
  all(undefined, false, ['who reads the meters?', 'cine citește contoarele?', 'cine vede dosarele?', 'can you see the room on the map?', 'vezi examenul la fizică?', 'când se citește contorul?', 'who sees the doctor on Monday?']);
});

test('requestIn: what is new, when nothing else is named', () => {
  all('news', false, [
    'ce e nou?', 'ce mai e nou?', 'ce avem nou?', 'salut! ce mai e nou?', 'ce noutăți sunt?', 's-a schimbat ceva?', 'ce s-a schimbat azi?', 'ultimele modificări', 'e ceva nou săptămâna asta?', 'ce am ratat?',
    'what is new?', "what's new?", 'any news?', 'did anything change?', 'what has changed since Monday?', 'latest updates', 'what did I miss?',
    'I was away for a week, what did I miss?', 'what happened while I was away?', 'what has changed since 15 December?', 'nu am mai intrat pe grup de o săptămână, ce am ratat?', 'ce s-a întâmplat cât am lipsit?', 'am lipsit o săptămână, ce e nou?',
  ]);
  all(undefined, false, ['ce e nou la fizică?', 'birou nou', 'any news about the exam?', 'has the room of the exam changed?', 'what did I miss last week?', 'ce am pierdut ieri?', 'ce e nou pe 12 ianuarie?', 'we have the exam on Monday, did anything change?', 'sunt nou aici', 'suntem noi în grup', 'I am new here', "I'm new"]);
});

test('requestIn: a question is none of them', () => {
  const asked = [
    'când se mută examenul?', 'se mută examenul?', 's-a mutat ședința?', 'mai avem curs vineri?', 'nu mai avem curs vineri?', 'is the exam now in Room 2?', 'when is the admin meeting?', 'când e ședința cu adminii?',
    'noul birou', 'schimbarea sălii', 'unde se schimbă buletinele?', 'mutarea', 'ce notă am la proiect?', 'nota la fizică', 'note de curs', 'unde se anunță rezultatele?', 'amintiri', 'și când e?',
    'cine e profesorul de chimie?', 'who teaches physics?', 'who is responsible for the budget?', 'send me the link', 'let me know when the exam is', 'contact for the visa', 'deadlines', 'atlas', '',
    'when does the group get the results?', 'when are they told the results?', 'tell me about the group project', 'unde se anunță rezultatele grupului?', 'spune-mi programul tuturor grupelor', 'scrie la fizică pentru grupul 101?',
    'in ce sala da examenul grupa mea?', 'la ce ora da examenul grupa mea?', 'pana cand trimite raportul echipa?', 'pe ce data scrie testul grupa mea?', 'at what time do the students hear the results?', 'la ce oră sunt anunțați studenții?', 'la ce oră anunță profa grupa?', 'when do they tell the students?', 'ce îmi spui despre echipă?', 'când îmi trimiți lista grupei?', 'la ce oră ne spui rezultatele grupei?', 'la ce oră vor fi anunțați colegii?',
    'cand trimiti raportul la colegi la chimie?', 'what can you tell everyone about the orion workshop?', // "you" can be anybody
    'ce zi are grupa 101 laborator?', 'do students get a certificate?', 'what do the students write at the exam?', 'did the students pass?', 'everybody in Room 2?',
    'when is the English course?', 'când e cursul de engleză?', 'engleză', 'which exam is in English?', 'e examenul în engleză?', 'english exam',
  ];
  all(undefined, true, asked);
  all(undefined, false, asked);
});

test('isRefusal, isAgreement: nothing but such phrases, and a long row of them is read at once', () => {
  for (const text of ['drop it', 'Drop it, it is wrong!', 'renunță', 'lasă-o', 'nu e bine', 'nu, e greșit', 'cancel. stop']) assert.equal(isRefusal(text), true, text);
  for (const text of ['', 'nu e azi', 'drop the room', 'no, at 10:00', 'greșit, e la 10']) assert.equal(isRefusal(text), false, text);
  for (const text of ['așa e', 'Asa e, bine.', 'salvează', 'salveaz-o', 'save it, looks good', 'ok, do it']) assert.equal(isAgreement(text), true, text);
  for (const text of ['', 'save it for Monday', 'bine, dar la 10', 'corect este 10:00']) assert.equal(isAgreement(text), false, text);
  assert.equal(isRefusal(`drop${' it is wrong\tdrop'.repeat(4000)}x`), false);
  assert.equal(isRefusal(`las${'-o\tlas'.repeat(4000)}x`), false);
  assert.equal(isAgreement(`salveaz${'o\tsalveaz'.repeat(4000)}!x`), false);
});
