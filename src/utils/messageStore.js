/**
 * Store mémoire borné des messages (id -> contenu proto).
 *
 * Sert de source pour le callback `getMessage` de Baileys : quand un
 * destinataire n'arrive pas à déchiffrer un message du bot, son app envoie une
 * demande de renvoi (retry receipt). Baileys appelle alors `getMessage(key)`
 * pour récupérer le contenu original et le ré-encrypter. Sans ce store, le
 * renvoi est impossible et le destinataire reste bloqué sur
 * « En attente de ce message ».
 */
const store = new Map(); // id -> WAMessageContent (msg.message)
const MAX_SIZE = 3000;

/** Mémorise le contenu d'un message par son id. */
export function rememberMessage(key, message) {
  const id = key?.id;
  if (!id || !message) return;
  if (store.size >= MAX_SIZE) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  store.set(id, message);
}

/** Récupère le contenu d'un message par sa clé (pour getMessage / retries). */
export function recallMessage(key) {
  const id = key?.id;
  return id ? store.get(id) : undefined;
}
