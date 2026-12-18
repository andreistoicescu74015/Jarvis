import ping from './ping.js';
import help from './help.js';
import man from './man.js';
import whoami from './whoami.js';
import status from './status.js';
import save from './save.js';
import yes from './yes.js';
import no from './no.js';
import list from './list.js';
import undo from './undo.js';
import weeks from './weeks.js';
import admin from './admin.js';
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
  save,
  yes,
  no,
  list,
  undo,
  weeks,
  status,
  admin,
  reset,
  shutdown,
  restart,
  logout,
];
