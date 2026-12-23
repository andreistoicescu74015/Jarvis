/** What every message for the bot starts with. */
export const NAME = 'jarvis';

/** People greet first: "Salut @Jarvis, când e examenul?". Nothing else can stand before the name. */
export const GREETING = /^(?:(?:hey|hi|hello|hei|salut|servus|neata|bun[aă](?: (?:ziua|seara|diminea[tț]a))?|good (?:morning|afternoon|evening))[\s,!.]+)+(?=@|jarvis)/iu;

/**
 * Parse a raw message into a command invocation. A message is for the bot only when it starts with its
 * name, also written `@jarvis`, with whitespace or punctuation after it (`Jarvis, when ...`). A greeting can stand
 * before the name. Returns null for every other message.
 *
 * @param {string} text
 * @returns {{ command: string, args: string[], rest: string, text: string } | null}  `text`: everything after
 *   the name, as typed.
 */
export function parse(text) {
  const said = (text ?? '').trim().replace(GREETING, '').replace(/^@/, '');
  if (said.slice(0, NAME.length).toLowerCase() !== NAME) return null;
  const tail = said.slice(NAME.length);
  // The punctuation has to end the word, so that `jarvis.com` and `jarvis-ul` are not calls. After a comma or a colon the
  // space is often forgotten: `jarvis,when ...`.
  const end = /^(?:[,:;.!?]*(?=\s|$)|[,:](?=\p{L}))/u.exec(tail);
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
