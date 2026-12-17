// Stockage en mémoire des groupes où le mode open-group est activé
const openedGroups = new Set();

/**
 * Vérifie si le mode open-group est activé pour un groupe donné
 * @param {string} remoteJid 
 * @returns {boolean}
 */
export function isGroupOpened(remoteJid) {
  return openedGroups.has(remoteJid);
}

/**
 * Active ou désactive le mode open-group pour un groupe
 * @param {string} remoteJid 
 * @param {boolean} isOpen 
 */
export function setGroupOpened(remoteJid, isOpen) {
  if (isOpen) {
    openedGroups.add(remoteJid);
  } else {
    openedGroups.delete(remoteJid);
  }
}

/**
 * Retourne l'ensemble des JIDs de groupes ouverts
 * @returns {string[]}
 */
export function getAllOpenedGroups() {
  return Array.from(openedGroups);
}
