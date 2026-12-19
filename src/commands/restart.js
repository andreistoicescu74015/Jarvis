/** @type {import('../core/registry.js').Command} */
export default {
  name: 'restart',
  summary: 'Restart Jarvis.',
  usage: 'jarvis restart',
  details: `Stops Jarvis and starts it again, which takes a few seconds. Nothing is lost. Outside a container, where nothing starts it again, it only stops.`,
  scope: { owner: true },
  requires: ['lifecycle.restart'],
  takes: (args) => !args.length,
  run: (ctx) => {
    ctx.lifecycle.restart();
    return 'Restarting. I am back in a few seconds.';
  },
};
