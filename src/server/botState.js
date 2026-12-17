// -----------------------------------------------------------------------------
// botState — petit état partagé du bot, lu par l'interface web secrète.
// Mis à jour depuis connection.js (QR, connexion ouverte/fermée).
// -----------------------------------------------------------------------------

const state = {
  status: "démarrage", // démarrage | qr | connecté | fermé
  qr: null, // chaîne QR brute (rendue en image côté navigateur)
  me: null, // numéro/JID du bot connecté
  connectedAt: null, // timestamp (ms) de la dernière connexion ouverte
  startedAt: Date.now(),
  lastEvent: Date.now(),
};

export function setQR(qr) {
  state.qr = qr || null;
  state.status = "qr";
  state.lastEvent = Date.now();
}

export function setConnected(me) {
  state.status = "connecté";
  state.me = me || null;
  state.qr = null;
  state.connectedAt = Date.now();
  state.lastEvent = Date.now();
}

export function setClosed() {
  state.status = "fermé";
  state.qr = null;
  state.lastEvent = Date.now();
}

export function snapshot() {
  return { ...state };
}
