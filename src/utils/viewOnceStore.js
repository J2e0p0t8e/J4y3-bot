// -----------------------------------------------------------------------------
// viewOnceStore — cache mémoire des Vues Uniques DÉJÀ DÉCHIFFRÉES à la réception.
//
// Pourquoi : quand on répond `!vv` à une Vue Unique, WhatsApp fournit un message
// cité TRONQUÉ (sans mediaKey) → impossible de déchiffrer après coup. La capture
// automatique (handleViewOnceCapture), elle, télécharge le média au moment où il
// arrive (là où la mediaKey existe). On stocke donc ce buffer déchiffré ici pour
// que `!vv` puisse le resservir de façon fiable, même sur un message cité tronqué.
//
// Indexé par deux clés : l'id du message (stanzaId) et la mediaKey (base64),
// car selon les cas `!vv` ne dispose que de l'une ou de l'autre.
// -----------------------------------------------------------------------------

const byId = new Map(); // stanzaId -> entry
const byKey = new Map(); // mediaKey(base64) -> entry
const MAX = 60; // nombre d'entrées conservées (bornage mémoire)
const MAX_BYTES = 16 * 1024 * 1024; // on ne met pas en cache les médias > 16 Mo

function trim(map) {
  while (map.size > MAX) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Mémorise un média de Vue Unique déchiffré.
 * @param {{id?:string, mediaKey?:string, mediaType:string, buffer:Buffer, caption?:string}} e
 */
export function storeViewOnce(e) {
  if (!e || !Buffer.isBuffer(e.buffer) || e.buffer.length > MAX_BYTES) return;
  const entry = {
    mediaType: e.mediaType,
    buffer: e.buffer,
    caption: e.caption || "",
    ts: Date.now(),
  };
  if (e.id) { byId.set(e.id, entry); trim(byId); }
  if (e.mediaKey) { byKey.set(e.mediaKey, entry); trim(byKey); }
}

/**
 * Récupère un média de Vue Unique en cache par id et/ou mediaKey.
 * @returns {{mediaType:string, buffer:Buffer, caption:string, ts:number}|null}
 */
export function getViewOnce({ id, mediaKey } = {}) {
  return (id && byId.get(id)) || (mediaKey && byKey.get(mediaKey)) || null;
}
