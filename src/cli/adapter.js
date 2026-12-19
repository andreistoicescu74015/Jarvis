import { createInterface } from 'node:readline';
import { toPlain } from '../core/format.js';

/**
 * CLI adapter: each stdin line becomes an inbound message; replies go to stdout. A typed `\n` is a line break,
 * because a change in the fixed form has several lines.
 * A dependency-free dev/test harness implementing the Adapter contract. Inbound
 * lines are handled one at a time (serialized) so replies stay ordered.
 *
 * @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [io]
 * @returns {import('../core/app.js').Adapter}
 */
export function createCliAdapter({ input = process.stdin, output = process.stdout } = {}) {
  /** @type {import('node:readline').Interface | undefined} */
  let rl;

  return {
    // Resolves when the input stream closes (EOF / Ctrl-D), after draining the queue.
    start({ onMessage }) {
      rl = createInterface({ input, output, terminal: false });
      let queue = Promise.resolve();

      rl.on('line', (line) => {
        const text = line.trim().replaceAll('\\n', '\n');
        if (!text) return;
        queue = queue
          .then(() =>
            onMessage({
              kind: 'message',
              text,
              chatId: 'cli',
              sender: 'cli-user',
              level: 'private',
              fromMe: false,
              raw: line,
            }),
          )
          .catch((err) => output.write(`error: ${err?.message ?? err}\n`));
      });

      return new Promise((resolve) => {
        rl.on('close', () => queue.then(resolve, resolve));
      });
    },

    send(_chatId, message) {
      output.write(`${toPlain(typeof message === 'string' ? message : message.text)}\n`);
    },

    stop() {
      rl?.close();
    },
  };
}
