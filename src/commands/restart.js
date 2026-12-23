/** @type {import('../core/registry.js').Command} */
export default {
  name: 'restart',
  summary: ['Restart me.', 'Repornește-mă.'],
  details: [
    'I stop and start again, which takes a few seconds. Nothing is lost. Outside a container, where nothing starts me again, I only stop.',
    'Mă opresc și pornesc din nou, în câteva secunde. Nu se pierde nimic. În afara unui container, unde nu mă pornește nimic la loc, doar mă opresc.',
  ],
  scope: { owner: true },
  requires: ['lifecycle.restart'],
  takes: (args) => !args.length,
  run: ({ lifecycle, say }) => {
    lifecycle.restart();
    return say('Restarting. I am back in a few seconds.', 'Repornesc. Revin în câteva secunde.');
  },
};
