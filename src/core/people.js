/**
 * A readable id: the phone number of a WhatsApp user, else the bare user part.
 *
 * @param {string} id
 * @returns {string}
 */
export function friendlyId(id) {
  const s = String(id || 'unknown');
  if (!s.includes('@')) return s;
  const user = s.split('@')[0].split(':')[0];
  return s.includes('@s.whatsapp.net') ? `+${user}` : user;
}

/** An id for the log, which has no reason to hold phone numbers: only its last three digits. */
export const masked = (id) => String(id ?? '').replace(/\d+(?=\d{3})/g, '...');
