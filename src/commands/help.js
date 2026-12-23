import { b, code, bullet, mono } from '../core/format.js';
import { PAGES } from '../core/pages.js';
import { nameFrom, nameIn } from '../core/registry.js';
import { isInScope } from '../core/scope.js';
import { fold } from '../kb/fold.js';
import { introText } from '../kb/intro.js';

/** The parts of the fixed form, which is no command. @type {import('../kb/words.js').Said} */
const FORM = [
  `${b('The fixed form')} works also when you cannot save in plain words. It is one message, with each part on its own line. On a computer, Shift+Enter makes a new line.\n` +
    `${mono('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00-16:00\nwhere: Room 2\ntext: Bring the plan.')}\n\n` +
    `${b('The first line')} under ${code('jarvis save')} says what to do, and with what: a name such as ${code('atlas/meeting')}, or a number from ${code('jarvis list')} such as ${code('#12')}.\n` +
    `${bullet([`${code('add')}: something new`, `${code('update')}: new values take the place of the old ones, and what you leave out stays`, `${code('move')}: another time or place`, `${code('fix')}: a mistake is corrected`, `${code('cancel')}: it no longer takes place at all`, `${code('retire')}: it goes out of the answers`, `${code('alias atlas')} with ${code('to: new office')}: one more name`, `${code('link atlas')} with ${code('to: orion')}: when nothing is saved about one any more, its name alone shows the other`])}\n\n` +
    `${b('The other lines')} are fields:\n` +
    `${bullet([`${code('when: 20.11 14:00-16:00')}, or ${code('3-5 feb')}, ${code('week 13-14')}, ${code('every fri 16:00-18:00')}, or ${code('tbd')} when the date is not known yet. Each separate day has its own ${code('when')} line. For one group: ${code('when: 20.11 14:00 (101)')}`, `${code('where: Room 2')}`, `${code('for: 101, 102/1')}: the numbers of the groups, such as classes or teams`, `${code('kind: deadline')} for a last day, or ${code('event')}, ${code('rule')}, ${code('link')}, ${code('info')}`, `${code('certainty: tentative')} when it is not confirmed yet, and ${code('certainty: confirmed')} when it is`, `${code('until: 22.01')}: the last day on which it is shown`, `${code('points: 10')}`, `${code('text: ...')}: everything else`, `${code('note: not on 15 January')}: for one day that is left out`, `${code('url: Calendar = https://...')}`])}\n\n` +
    `${code('until: -')} takes a field away. With ${code('was: Room 2')}, the change is refused when something else is saved.\nAll the rules: ${PAGES.form}`,
  `${b('Forma fixă')} merge și când nu poți salva în cuvinte obișnuite. E un singur mesaj, cu fiecare parte pe rândul ei. Pe calculator, Shift+Enter face un rând nou.\n` +
    `${mono('jarvis save\nadd atlas/ședință\nwhen: în fiecare vineri 14:00-16:00\nwhere: Sala 2\ntext: Aduceți planul.')}\n\n` +
    `${b('Primul rând')} de sub ${code('jarvis save')} spune ce faci și cu ce: un nume ca ${code('atlas/ședință')} sau un număr din ${code('jarvis list')}, ca ${code('#12')}.\n` +
    `${bullet([`${code('add')}: ceva nou`, `${code('update')}: valorile noi le înlocuiesc pe cele vechi, iar ce nu scrii rămâne`, `${code('move')}: altă oră, altă zi sau alt loc`, `${code('fix')}: corectezi o greșeală`, `${code('cancel')}: nu mai are loc deloc`, `${code('retire')}: nu mai apare în răspunsuri`, `${code('alias atlas')} cu ${code('to: biroul nou')}: încă un nume`, `${code('link atlas')} cu ${code('to: orion')}: când despre unul nu mai e nimic salvat, numele lui îl arată pe celălalt`])}\n\n` +
    `${b('Celelalte rânduri')} sunt câmpuri:\n` +
    `${bullet([`${code('when: 20.11 14:00-16:00')}, sau ${code('3-5 feb')}, ${code('săptămâna 13-14')}, ${code('în fiecare vineri 16:00-18:00')}, sau ${code('tbd')} când data nu se știe încă. Fiecare zi separată are rândul ei ${code('when')}. Pentru o singură grupă: ${code('when: 20.11 14:00 (101)')}`, `${code('where: Sala 2')}: locul`, `${code('for: 101, 102/1')}: numerele grupelor, de exemplu clase sau echipe`, `${code('kind: deadline')} pentru un termen, sau ${code('event')}, ${code('rule')}, ${code('link')}, ${code('info')}`, `${code('certainty: tentative')} când nu e confirmat încă și ${code('certainty: confirmed')} când e`, `${code('until: 22.01')}: ultima zi în care apare`, `${code('points: 10')}: punctajul`, `${code('text: ...')}: tot restul`, `${code('note: nu pe 15 ianuarie')}: pentru o singură zi care se sare`, `${code('url: Calendar = https://...')}: un link`])}\n\n` +
    `${code('until: -')} scoate un câmp. Cu ${code('was: Sala 2')}, schimbarea e refuzată dacă e salvat altceva.\nToate regulile, în engleză: ${PAGES.form}`,
];

/** What people write for the name of a topic. */
const TOPICS = new Map([
  ['form', 'form|forma|forma fixa|fixed form|the fixed form|field|fields|camp|campuri|campurile'],
  ['save', 'saving|salvare|salvez|salvarea|adaug|add'],
  ['weeks', 'week|saptamana|saptamani|saptamanile'],
  ['admin', 'admins|admini|adminii'],
].flatMap(([topic, names]) => names.split('|').map((name) => [name, topic])));
const topicOf = (args) => {
  const asked = fold(args.join(' '));
  return TOPICS.get(asked) ?? nameFrom(asked);
};

/** One command in full: what it does, who may use it, and the details. */
function commandText(cmd, ctx) {
  const { say } = ctx;
  const who = cmd.scope?.owner ? say(' (only for the owner)', ' (doar pentru proprietar)') : cmd.scope?.admin ? say(' (only for admins)', ' (doar pentru admini)') : '';
  const details = typeof cmd.details === 'function' ? cmd.details(ctx) : cmd.details;
  return `${b(`jarvis ${nameIn(cmd.name, ctx.lang)}`)}${who}: ${say(...cmd.summary)}\n\n${say(...details)}`;
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'help',
  summary: ['Show how to ask, what I know about and what you can send.', 'Arată cum întrebi, despre ce știu și ce poți trimite.'],
  details: [
    `${code('jarvis help save')} explains one command. ${code('jarvis ajutor')} shows the same in Romanian.`,
    `${code('jarvis ajutor save')} explică o comandă. ${code('jarvis help')} arată același lucru în engleză.`,
  ],
  takes: (args, { commands }) => !args.length || ['form', ...commands.map((c) => c.name)].includes(topicOf(args)),
  meant: /^(?:(?:what|which|ce) (?:commands?|comenzi)(?: .{0,20})?|commands?|(?:the )?commands|comenzi(?:le)?|menu|meniu|instructiuni|instructions|manual|(?:what can i do|ce pot (?:sa )?fac\w*)(?: (?:here|aici|(?:with|as|cu|ca) \w+(?: \w+)?))?)$/,
  run: (ctx) => {
    const { say, commands, isAdmin, admins, level } = ctx;
    const topic = ctx.args.length ? topicOf(ctx.args) : undefined;
    if (topic === 'form') return say(...FORM);
    const named = commands.find((c) => c.name === topic);
    if (named) return commandText(named, ctx);

    const out = [introText(ctx)];
    // Somebody who only asks needs no command. The others see only what they can run.
    const list = (title, chosen) => chosen.length && out.push(`${b(title)}\n${bullet(chosen.map((c) => `${code(`jarvis ${nameIn(c.name, ctx.lang)}`)}: ${say(...c.summary)}`))}`);
    if (isAdmin && level === 'group') out.push(say(`For my admins: ${code('jarvis help')} in a private chat also shows what you can send.`, `Pentru adminii mei: ${code('jarvis ajutor')}, trimis în privat, arată și ce puteți trimite.`));
    else if (isAdmin) {
      const mine = commands.filter((c) => isInScope(c.scope, ctx) && c.name !== 'help');
      list(say('As an admin you can also send:', 'Ca admin poți trimite și:'), mine.filter((c) => !c.scope?.owner));
      list(say('Only the owner can send:', 'Doar proprietarul poate trimite:'), mine.filter((c) => c.scope?.owner));
      out.push(say(`To read more about one of them, send its name after ${code('jarvis help')}, such as ${code('jarvis help undo')}.`, `Ca să afli mai multe despre una din ele, scrie numele ei după ${code('jarvis ajutor')}, de exemplu ${code('jarvis ajutor undo')}.`));
    }
    // With no owner, the one who set the bot up is told how to become it, but not a whole group.
    if (!admins.hasOwner() && level === 'private') {
      out.push(say(`I have no owner yet: send ${code('jarvis admin claim')} here to become the owner.`, `Încă nu am proprietar: trimite ${code('jarvis admin claim')} aici ca să iei rolul de proprietar.`));
    }
    return out.join('\n\n');
  },
};
