/**
 * Parse a raw message into a command invocation. A message is for the bot only when it starts with its
 * name: the prefix, also written `@jarvis`, with whitespace or punctuation after it (`Jarvis, when ...`).
 * Returns null for every other message.
 *
 * @param {string} text
 * @param {string} [prefix='jarvis']
 * @returns {{ command: string, args: string[], rest: string, text: string } | null}  `text`: everything after
 *   the name, as typed.
 */
export function parse(text, prefix = 'jarvis') {
  const said = (text ?? '').trim().replace(/^@/, '');
  if (said.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) return null;
  const tail = said.slice(prefix.length);
  // The punctuation has to end the word, so that `jarvis.com` and `jarvis-ul` are not calls.
  const end = /^[,:;.!?]*(?=\s|$)/.exec(tail);
  if (!end) return null;

  const after = tail.slice(end[0].length).trim();
  if (!after) return { command: '', args: [], rest: '', text: '' };

  const parts = after.split(/\s+/);
  return {
    command: parts[0].toLowerCase(),
    args: parts.slice(1),
    rest: after.slice(parts[0].length).trim(),
    text: after,
  };
}
