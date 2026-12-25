import { isJidGroup, isLidUser, isPnUser, jidNormalizedUser } from 'baileys';
import { sameUser } from '../core/scope.js';

/**
 * WhatsApp knows a person by two ids: the phone number, and the LID, which names the account. A message
 * carries one or both, and an admin is usually added by number, so the pairs are kept to recognize the same
 * person by either. WhatsApp's servers write the ids on a message, not its sender, so the newest pair is the
 * right one: a number that changed hands has the LID of its new owner. When a message has only the LID, the
 * adapter gives the pair that Baileys remembers.
 *
 * @param {import('../store/index.js').Store} store
 */
export function createIdentityStore(store) {
  const kv = store.scoped('wa-identity');
  const norm = (j) => (j ? jidNormalizedUser(j) || '' : '');
  const pnOf = (lid) => kv.get(`lid:${lid}`);
  const lidOf = (pn) => kv.get(`pn:${pn}`);

  /** Learn the pair on a message key. In a group both ids are on the participant, in a private chat on the chat. */
  function learn(key) {
    const ids = [key?.participant, key?.participantAlt, ...(isJidGroup(key?.remoteJid) ? [] : [key?.remoteJid, key?.remoteJidAlt])].map(norm);
    const lid = ids.find((j) => isLidUser(j));
    const pn = ids.find((j) => isPnUser(j));
    if (!lid || !pn || (pnOf(lid) === pn && lidOf(pn) === lid)) return;
    store.transaction(() => {
      if (pnOf(lid)) kv.delete(`pn:${pnOf(lid)}`);
      if (lidOf(pn)) kv.delete(`lid:${lidOf(pn)}`);
      kv.set(`lid:${lid}`, pn);
      kv.set(`pn:${pn}`, lid);
    });
  }

  /** The phone-number form of an id when it is known, else the id. */
  function resolve(jid) {
    const j = norm(jid);
    return (isLidUser(j) && pnOf(j)) || j;
  }

  /** The LID of a person, which stays with the account when the number changes, or '' when it is not known. */
  function accountOf(jid) {
    const j = norm(jid);
    return isLidUser(j) ? j : lidOf(j) || '';
  }

  /** Whether two ids are the same person. */
  const same = (a, b) => !!a && !!b && (sameUser(norm(a), norm(b)) || sameUser(resolve(a), resolve(b)));

  return { learn, resolve, accountOf, same };
}
