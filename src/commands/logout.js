import { code } from '../core/format.js';

/** @type {import('../core/registry.js').Command} */
export default {
  name: 'logout',
  summary: 'Disconnect and forget this WhatsApp session.',
  usage: 'jarvis logout',
  details:
    'Unlinks this WhatsApp device and forgets the login, then restarts and prints a fresh QR code.\n' +
    'You pair again by scanning it, the way you did the first time.\n' +
    'Your data stays: the information, the owner and the admins are all still there afterwards.\n' +
    `${code('jarvis reset all')} is the opposite - it wipes the data and keeps the login.`,
  scope: { owner: true },
  requires: ['lifecycle.logout'],
  takes: (args) => !args.length,
  run: (ctx) => {
    ctx.lifecycle.logout();
    return 'Logging out. To connect me again, scan the new QR code in the log on the server.';
  },
};
