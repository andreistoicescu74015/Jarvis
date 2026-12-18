/**
 * Fold text for matching: lowercase, without diacritics, single spaces. "Ședință  Atlas" and
 * "sedinta atlas" become the same string. Never use it on text that is shown back.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** A folded key segment: letters and digits, words joined by single dashes. */
const segment = (s) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Turn a typed target ("Atlas/Report 2") into a key ("atlas/report-2"), or '' when it cannot be one: an
 * empty segment, or more than three of them.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function toKey(text) {
  const parts = String(text ?? '').split('/').map(segment);
  return parts.length <= 3 && parts.every(Boolean) ? parts.join('/') : '';
}
