/** What every message for the bot starts with. */
export const NAME = 'jarvis';

/** People greet first: "Salut @Jarvis, când e examenul?". Nothing else can stand before the name. */
export const GREETING = new RegExp(
  '^(?:(?:hey|hi|hello|hei|salut(?:are)?|servus|noroc|nea[tțţ]a|(?:ziua|noapte) bun[aă]|bun[aă](?: (?:ziua|seara|diminea[tțţ]a))?|good (?:morning|afternoon|evening|day|night))' +
    '(?: there)?[\\s,!.]+){1,3}(?=@|["\'`*_~]*@?jarvis)',
  'iu', // at most three greetings: many of "bună ziua" in a row can be split in many ways, and every message of a group is tried
);

/** Whoever copies a command from a reply or from a page can take the signs around it too: "- `jarvis help`". */
const SIGNS = /^(?:[>"'`*_~\u201c-\u201e\u00ab]|[-\u2022]\s|\s)+(?=@?jarvis)/iu;
const SIGN_AT_END = /["'`*_~\u201c-\u201e\u00bb]$/u;

/** A message without the signs around it, or around its first word: those before the name, and as many that close them. */
function unwrapped(text) {
  const before = SIGNS.exec(text)?.[0] ?? '';
  let open = before.replace(/[\s>\u2022-]/gu, '').length;
  let inner = text.slice(before.length);
  if (open && /^@?jarvis[`*_~]/i.test(inner)) return inner.replace(/[`*_~]+/, ''); // and "jarvis" in quotes is only spoken of
  // `"jarvis yes" saves it` tells others about a command.
  if (/["'`\u201c-\u201e\u00ab]\s*$/u.test(before) && /["'`\u201c\u201d\u00bb]\s/u.test(inner) && !SIGN_AT_END.test(inner)) return text;
  for (; open && SIGN_AT_END.test(inner); open--) inner = inner.slice(0, -1).trimEnd();
  return inner;
}

/** The greeting before the name, or ''. @param {string} text */
export const greetingIn = (text) => GREETING.exec(unwrapped((text ?? '').trim()))?.[0] ?? '';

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
  const all = unwrapped((text ?? '').trim());
  const said = unwrapped(all.replace(GREETING, '')).replace(/^@/, '');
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
