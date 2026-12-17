export const config = {
  botName: "J4y3-Bot",
  ownerName: "J4y3 Admin",

  // Numéro principal du propriétaire (LIVRAISON des DM : vues uniques,
  // rapports anti-delete, notifications scheduler). Défini dans .env
  // (OWNER_NUMBER) — jamais en dur dans le code (évite d'exposer le numéro).
  ownerNumber: process.env.OWNER_NUMBER || "",

  // Tous les identifiants reconnus comme "propriétaire" pour le CONTRÔLE
  // D'ACCÈS (isOwner) : variantes de numéro + ID interne LID. Défini dans
  // .env (OWNER_NUMBERS, séparés par des virgules).
  ownerNumbers: (process.env.OWNER_NUMBERS || process.env.OWNER_NUMBER || "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean),

  prefix: "!",
  sessionDir: "./auth_info_baileys",
  allowSelfResponse: true, // Permet au bot de répondre à ses propres commandes pour les tests

  // Configuration Anti-Spam Groupe
  antiSpamEnabled: true,
  spamMaxMessages: 10,       // Seuil de messages
  spamTimeWindowMs: 180000,  // Fenêtre de temps en ms (3 minutes)

  // Configuration Interception Messages Supprimés (Anti-Delete / Snipe)
  antiDeleteEnabled: true,        // Enregistre et intercepte tous les messages supprimés ("Delete for everyone")
  antiDeleteStatusEnabled: true,  // Récupère aussi les statuts supprimés
  antiDeleteForwardToDM: true,    // Envoie instantanément le message supprimé en DM à l'Owner
  antiDeleteChat: "",             // JID de destination override (vide = DM Owner)
  antiDeleteSkipGroups: [],       // Groupes dont les suppressions sont ignorées
  captureAllVV: true,             // Capture automatiquement toutes les Vues Uniques et les transmet à l'Owner

  // Taille max d'un média mis en cache pour l'anti-delete (au-delà, on ne
  // stocke que le texte pour éviter la saturation RAM sur VPS).
  antiDeleteMaxMediaBytes: 5 * 1024 * 1024, // 5 Mo
  antiDeleteCacheLimit: 500,                // Nb max de messages en cache

  // Configuration Furtivité & Anti-Ban (VPS / Proxy)
  proxyUrl: process.env.PROXY_URL || "", // Ex: "http://user:pass@host:port" pour masquer l'IP VPS
  enableHumanDelays: true,               // Simule un délai de réaction/frappe humain (1.5s - 3.5s)
  minHumanDelayMs: 1500,
  maxHumanDelayMs: 3500,

  // Configuration Reconnexions avec Backoff Exponentiel
  baseReconnectDelayMs: 4000,            // Délai initial (4s)
  maxReconnectDelayMs: 60000,            // Plafond maximal de reconnexion (60s)
  logLevel: "silent",

  // Âge max (ms) d'un message pour être traité (anti-replay au redémarrage).
  maxMessageAgeMs: 60000,

  // ---------------------------------------------------------------
  // Chatbot IA (Multi-Personnalités)
  // ---------------------------------------------------------------
  aiAutoReply: false,
  aiProvider: "groq",
  aiModel: "", // Laisse vide pour utiliser le défaut de aiService.js
  aiMaxContextMessages: 10,
  aiRespondToGroups: false,
  aiTypingDelayMsMin: 2500,
  aiTypingDelayMsMax: 8000,
  aiAllowedNumbers: [],
  aiBlockedNumbers: [],
  aiRomanticNumbers: [],
};

/**
 * Construit le JID WhatsApp de destination DM du propriétaire.
 * Source unique de vérité : plus aucun numéro codé en dur dans les commandes.
 */
export function getOwnerJid() {
  const num = String(config.ownerNumber || "").replace(/\D/g, "");
  return num ? `${num}@s.whatsapp.net` : null;
}
