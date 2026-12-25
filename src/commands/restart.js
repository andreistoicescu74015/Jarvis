/** @type {import('../core/registry.js').Command} */
export default {
  name: 'restart',
  summary: ['Restart me.', 'Repornește-mă.'],
  details: [
    'I stop and start again, which takes a few seconds. What is saved stays, but a change that waits for a yes has to be sent again. If I was started without Docker, I only stop.',
    'Mă opresc și pornesc din nou, în câteva secunde. Ce e salvat rămâne, dar o schimbare care așteaptă un da trebuie trimisă din nou. Dacă am fost pornit fără Docker, doar mă opresc.',
  ],
  scope: { owner: true },
  requires: ['lifecycle.restart'],
  takes: (args) => !args.length || (args.length === 1 && args[0].toLowerCase() === 'now'),
  meant: /^(?:(?:re)?porneste(?:-?te)?|reboot|reload|relanseaza)$/,
  run: ({ lifecycle, say }) => {
    lifecycle.restart();
    return say('Restarting. I am back in a few seconds.', 'Repornesc. Revin în câteva secunde.');
  },
};
