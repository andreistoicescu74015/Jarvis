// Container HEALTHCHECK entry point. The bot writes a heartbeat (epoch ms) to a file while
// it is connected to WhatsApp; this exits 0 if that heartbeat is recent, 1 otherwise. Docker marks the
// container unhealthy on repeated non-zero exits. Keep this dependency-light (no sqlite) so it runs fast.
import { readFileSync } from 'node:fs';
import { HEALTH_FILE, isFresh, MAX_AGE_MS } from './health.js';

let healthy = false;
try {
  healthy = isFresh(readFileSync(HEALTH_FILE, 'utf8'), Date.now(), MAX_AGE_MS);
} catch {
  healthy = false; // missing/unreadable heartbeat -> not healthy
}
process.exit(healthy ? 0 : 1);
