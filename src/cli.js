import { createApp } from './core/app.js';
import { createCliAdapter } from './cli/adapter.js';
import { createRegistry } from './core/registry.js';
import { createDispatcher } from './core/dispatch.js';
import { createLogger } from './core/log.js';
import { commands } from './commands/index.js';
import { createStore } from './store/index.js';
import { ownerFromEnv, wipeKeepingAdmins } from './core/admins.js';
import { copilotFromEnv } from './ai/copilot.js';

// No preset owner (mirrors production): claim the role in-session with `jarvis admin claim`, or set
// JARVIS_OWNER=cli-user. The CLI sender is `cli-user`.
const registry = createRegistry(commands);
const store = createStore({ path: process.env.JARVIS_DB || 'data/jarvis.db' });
const log = createLogger({ level: process.env.LOG_LEVEL || 'info' });
// On the CLI, shutdown and restart end the process; there is no session to log out of.
const lifecycle = {
  shutdown: () => process.exit(0),
  restart: () => process.exit(1),
  wipe: () => { wipeKeepingAdmins(store); process.exit(1); },
};
const adapter = createCliAdapter();
const app = createApp(adapter, {
  handle: createDispatcher(registry, { owner: ownerFromEnv(process.env, { log }), store, log, lifecycle, ask: copilotFromEnv(process.env, log) }),
});

await app.start();
store.close();
