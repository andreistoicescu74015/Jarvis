import ping from './ping.js';
import help from './help.js';
import man from './man.js';
import whoami from './whoami.js';
import status from './status.js';
import anunt from './anunt.js';
import da from './da.js';
import nu from './nu.js';
import admin from './admin.js';
import groups from './groups.js';
import ai from './ai.js';
import schedule from './schedule.js';
import reset from './reset.js';
import shutdown from './shutdown.js';
import restart from './restart.js';
import logout from './logout.js';

/**
 * The full command set, in one place. Both composition roots (`cli.js`,
 * `whatsapp-main.js`) build their registry from this list, so adding a command is a
 * single edit here instead of two parallel import blocks that can drift.
 */
export const commands = [
  ping,
  help,
  man,
  whoami,
  anunt,
  da,
  nu,
  status,
  admin,
  groups,
  ai,
  schedule,
  reset,
  shutdown,
  restart,
  logout,
];
