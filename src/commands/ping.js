/** @type {import('../core/registry.js').Command} */
export default {
  name: 'ping',
  summary: ['Check that I am here.', 'Verifică dacă sunt aici.'],
  details: [
    'I answer "pong" when I am running and can write in this chat.',
    'Răspund "pong" dacă sunt pornit și pot scrie în acest chat.',
  ],
  takes: (args) => !args.length,
  run: () => 'pong',
};
