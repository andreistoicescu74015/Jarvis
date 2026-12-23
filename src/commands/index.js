import save from './save.js';
import yes from './yes.js';
import no from './no.js';
import undo from './undo.js';
import list from './list.js';
import weeks from './weeks.js';
import status from './status.js';
import admin from './admin.js';
import whoami from './whoami.js';
import ping from './ping.js';
import help from './help.js';
import reset from './reset.js';
import restart from './restart.js';
import logout from './logout.js';
import shutdown from './shutdown.js';

/**
 * The full command set, in one place and in the order in which `help` shows it. Both composition roots (`cli.js`,
 * `whatsapp-main.js`) build their registry from this list, so adding a command is a
 * single edit here instead of two parallel import blocks that can drift.
 */
export const commands = [
  save,
  yes,
  no,
  undo,
  list,
  weeks,
  status,
  admin,
  whoami,
  ping,
  help,
  reset,
  restart,
  logout,
  shutdown,
];
