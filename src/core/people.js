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
