import { b, code, bullet, mono } from '../core/format.js';
import { PAGES } from '../core/pages.js';
import { isInScope } from '../core/scope.js';
import { introText } from '../kb/intro.js';

/** The parts of the fixed form, which is no command. @type {import('../kb/words.js').Said} */
const FORM = [
  `${b('The fixed form')} works also when you cannot save in plain words. The first line under ${code('jarvis save')} says what to do and with what, and each line under it is a field:\n` +
    `${mono('jarvis save\nadd atlas/meeting\nwhen: every fri 14:00-16:00\nwhere: Room 2\ntext: Bring the plan.')}\n\n` +
    `${b('The first line')}, with a name such as ${code('atlas/meeting')}, or with a number from ${code('jarvis list')} such as ${code('#12')}:\n` +
    `${bullet([`${code('add')}: something new`, `${code('update')}: other values, and what you leave out stays`, `${code('move')}: another time or place`, `${code('fix')}: a mistake is corrected`, `${code('cancel')}: it no longer takes place at all`, `${code('retire')}: it goes out of the answers`, `${code('alias atlas')} with ${code('to: new office')}: one more name`, `${code('link atlas')} with ${code('to: orion')}: the two belong together`])}\n\n` +
    `${b('The fields')}:\n` +
    `${bullet([`${code('when: 20.11 14:00-16:00')}, or ${code('3-5 feb')}, ${code('week 13-14')}, ${code('every fri 16:00-18:00')}, ${code('tbd')}`, `${code('where: Room 2')}`, `${code('for: 101, 102/1')}: the groups`, `${code('kind: deadline')} for a last day, or ${code('event')}, ${code('rule')}, ${code('link')}, ${code('info')}`, `${code('certainty: tentative')}: not confirmed yet`, `${code('until: 22.01')}: the last day it is shown`, `${code('points: 10')}`, `${code('text: ...')} and ${code('note: ...')}`, `${code('url: Calendar = https://...')}`])}\n\n` +
    `${code('until: -')} removes a field. With ${code('was: Room 2')} the change is refused when something else is saved.\nAll the rules: ${PAGES.form}`,
  `${b('Forma fixă')} merge și când nu poți salva în cuvinte obișnuite. Primul rând de sub ${code('jarvis save')} spune ce faci și cu ce, iar fiecare rând de sub el e un câmp:\n` +
    `${mono('jarvis save\nadd atlas/ședință\nwhen: în fiecare vineri 14:00-16:00\nwhere: Sala 2\ntext: Aduceți planul.')}\n\n` +
    `${b('Primul rând')}, cu un nume ca ${code('atlas/ședință')} sau cu un număr din ${code('jarvis list')}, ca ${code('#12')}:\n` +
    `${bullet([`${code('add')}: ceva nou`, `${code('update')}: alte valori, iar ce nu scrii rămâne`, `${code('move')}: altă oră, altă zi sau alt loc`, `${code('fix')}: corectezi o greșeală`, `${code('cancel')}: nu mai are loc deloc`, `${code('retire')}: nu mai apare în răspunsuri`, `${code('alias atlas')} cu ${code('to: biroul nou')}: încă un nume`, `${code('link atlas')} cu ${code('to: orion')}: cele două țin una de alta`])}\n\n` +
    `${b('Câmpurile')}:\n` +
    `${bullet([`${code('when: 20.11 14:00-16:00')}, sau ${code('3-5 feb')}, ${code('săptămâna 13-14')}, ${code('în fiecare vineri 16:00-18:00')}, ${code('tbd')} (nu se știe încă)`, `${code('where: Sala 2')}: locul`, `${code('for: 101, 102/1')}: grupele`, `${code('kind: deadline')} pentru un termen, sau ${code('event')}, ${code('rule')}, ${code('link')}, ${code('info')}`, `${code('certainty: tentative')}: încă neconfirmat`, `${code('until: 22.01')}: ultima zi în care apare`, `${code('points: 10')}: punctajul`, `${code('text: ...')} și ${code('note: ...')}`, `${code('url: Calendar = https://...')}: un link`])}\n\n` +
    `${code('until: -')} scoate un câmp. Cu ${code('was: Sala 2')}, schimbarea e refuzată dacă e salvat altceva.\nToate regulile, în engleză: ${PAGES.form}`,
];

/** One command in full: what it does, who may use it, and the details. */
function commandText(cmd, ctx) {
  const { say } = ctx;
  const who = cmd.scope?.owner ? say(' (only for the owner)', ' (doar pentru proprietar)') : cmd.scope?.admin ? say(' (only for admins)', ' (doar pentru admini)') : '';
  const details = typeof cmd.details === 'function' ? cmd.details(ctx) : cmd.details;
  return `${b(`jarvis ${cmd.name}`)}${who}: ${say(...cmd.summary)}\n\n${say(...details)}`;
}

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'help',
  summary: ['Show how to ask, what I know about and what you can send.', 'Arată cum întrebi, despre ce știu și ce poți trimite.'],
  details: [
    `${code('jarvis help save')} explains one command. ${code('jarvis ajutor')} shows the same in Romanian.`,
    `${code('jarvis ajutor save')} explică o comandă. ${code('jarvis help')} arată același lucru în engleză.`,
  ],
  takes: (args, { commands }) => !args.length || (args.length === 1 && ['form', ...commands.map((c) => c.name)].includes(args[0].toLowerCase())),
  run: (ctx) => {
    const { say, commands, isAdmin, admins, level } = ctx;
    const topic = ctx.args[0]?.toLowerCase();
    if (topic === 'form') return say(...FORM);
    const named = commands.find((c) => c.name === topic);
    if (named) return commandText(named, ctx);

    const out = [introText(ctx)];
    // Somebody who only asks needs no command. The others see only what they can run.
    const list = (title, chosen) => chosen.length && out.push(`${b(title)}\n${bullet(chosen.map((c) => `${code(`jarvis ${c.name}`)}: ${say(...c.summary)}`))}`);
    if (isAdmin) {
      const mine = commands.filter((c) => isInScope(c.scope, ctx) && c.name !== 'help');
      list(say('As an admin you can also send:', 'Ca admin poți trimite și:'), mine.filter((c) => !c.scope?.owner));
      list(say('Only the owner can send:', 'Doar proprietarul poate trimite:'), mine.filter((c) => c.scope?.owner));
      out.push(say(`${code('jarvis help save')} shows how to save something, and ${code('jarvis help list')} how to use a command.`, `${code('jarvis ajutor save')} arată cum salvezi ceva, iar ${code('jarvis ajutor list')} cum folosești o comandă.`));
    }
    // With no owner, the one who set the bot up is told how to become it, but not a whole group.
    if (!admins.hasOwner() && level === 'private') {
      out.push(say(`I have no owner yet: send ${code('jarvis admin claim')} here to become the owner.`, `Încă nu am proprietar: trimite ${code('jarvis admin claim')} aici ca să devii proprietarul.`));
    }
    return out.join('\n\n');
  },
};
