import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
  ALL_WA_PATCH_NAMES,
} from "@whiskeysockets/baileys";
import { getAuthState } from "./auth/index.js";
import qrcode from "qrcode-terminal";
import NodeCache from "node-cache";
import { HttpsProxyAgent } from "https-proxy-agent";
import { config } from "./config.js";
import { log, logger } from "./utils/logger.js";
import { handleIncomingMessage } from "./handlers/messageHandler.js";
import { handleUpsert, handleUpdate } from "./services/antidelete.js";
import { cachedGroupMetadata, invalidateGroupMetadata } from "./utils/group.js";
import { rememberMessage, recallMessage } from "./utils/messageStore.js";
import { setQR, setConnected, setClosed } from "./server/botState.js";

// Cache mémoire pour éviter les boucles de tentatives de messages et désynchronisations Bad MAC
const msgRetryCounterCache = new NodeCache({ stdTTL: 300, checkperiod: 60 });
let reconnectAttempts = 0;
let currentSock = null;

export function getCurrentSocket() {
  return currentSock;
}

// Set global pour stocker les contacts connus (requis pour envoyer des statuts visibles)
const knownContacts = new Set();

// 🛡️ VERROU DE DÉMARRAGE : le bot refuse tout message tant qu'il n'est pas "prêt",
// ce qui empêche le re-traitement des messages bufferisés lors d'un restart.
export let botReady = false;

export async function connectToWhatsApp(commandHandler) {
  // Fermer proprement un éventuel socket précédent (évite l'empilement de
  // connexions/listeners après plusieurs reconnexions).
  if (currentSock) {
    try { currentSock.ev.removeAllListeners(); currentSock.end(undefined); } catch { /* ignore */ }
    currentSock = null;
  }
  botReady = false;

  const { state, saveCreds, clear } = await getAuthState();
  const { version, isLatest } = await fetchLatestBaileysVersion();

  log.info(`Initialisation de ${config.botName} avec Baileys v${version.join(".")} (Dernière version: ${isLatest})`);

  const socketOptions = {
    version,
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger)
    },
    msgRetryCounterCache,
    cachedGroupMetadata, // Sert le cache local à Baileys → moins d'appels réseau
    // Permet à Baileys de RENVOYER un message qu'un destinataire n'a pas pu
    // déchiffrer (retry receipt) → supprime le « En attente de ce message ».
    getMessage: async (key) => recallMessage(key),
    generateHighQualityLinkPreview: true,
    browser: Browsers.ubuntu("Chrome"),
    syncFullHistory: true,
    markOnlineOnConnect: false,
    connectTimeoutMs: 60000,
    keepAliveIntervalMs: 30000
  };

  if (config.proxyUrl && config.proxyUrl.trim() !== "") {
    log.info(`🛡️ Connexion routée via le Proxy : ${config.proxyUrl.split("@").pop()}`);
    socketOptions.agent = new HttpsProxyAgent(config.proxyUrl);
  }

  const sock = makeWASocket(socketOptions);
  currentSock = sock;

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      log.qr();
      qrcode.generate(qr, { small: true });
      setQR(qr); // expose le QR à la console web secrète
    }

    if (connection === "close") {
      botReady = false;
      setClosed();
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      log.warn(`Connexion fermée. Code statut: ${statusCode}. Reconnexion: ${shouldReconnect}`);

      if (shouldReconnect) {
        reconnectAttempts++;
        const baseDelay = config.baseReconnectDelayMs || 4000;
        const maxDelay = config.maxReconnectDelayMs || 60000;
        const expDelay = Math.min(maxDelay, baseDelay * Math.pow(1.5, Math.min(reconnectAttempts, 8)));
        const totalDelay = expDelay + Math.floor(Math.random() * 2000);
        log.info(`🛡️ [ANTI-BAN] Reconnexion (#${reconnectAttempts}) dans ${(totalDelay / 1000).toFixed(1)}s...`);
        setTimeout(() => connectToWhatsApp(commandHandler), totalDelay);
      } else {
        log.error("Session déconnectée (loggedOut). Nettoyage de la session et arrêt du process.");
        // Efface la session (dossier local OU store distant) pour repartir
        // sur un QR propre au prochain démarrage, au lieu de boucler sur des
        // identifiants morts.
        Promise.resolve(clear?.())
          .catch((e) => log.warn(`[auth] clear(): ${e?.message || e}`))
          .finally(() => process.exit(1)); // PM2/systemd/Render relance → nouveau QR.
      }
    } else if (connection === "open") {
      reconnectAttempts = 0;
      setConnected(sock.user?.id); // informe la console web secrète
      log.success(`🎉 ${config.botName} est connecté à WhatsApp avec succès !`);

      botReady = false;
      setTimeout(() => {
        botReady = true;
        log.info("🛡️ [ANTI-REPLAY] Verrou levé — le bot accepte les nouveaux messages.");
      }, 10000);

      // Synchronisation de l'état global WhatsApp : alimente les événements
      // contacts.upsert (→ knownContacts, utilisé par le scheduler de statuts).
      try {
        sock.resyncAppState(ALL_WA_PATCH_NAMES, false).then(() => {
          log.info("[Sync] 🔄 ResyncAppState terminé (contacts synchronisés).");
        }).catch((err) => {
          log.warn(`[Sync] resyncAppState: ${err.message}`);
        });
      } catch (err) {}

      import("./services/scheduler.js").then((mod) => {
        mod.default.startScheduler(sock, {
          getStatusJidList: () => Array.from(knownContacts)
        });
      });
    }
  });

  sock.ev.on("creds.update", saveCreds);

  // Mémoriser les contacts connus (audience des statuts planifiés via scheduler).
  sock.ev.on("contacts.upsert", (contacts) => {
    for (const contact of contacts) {
      if (contact.id && contact.id !== "status@broadcast") knownContacts.add(contact.id);
    }
  });

  // Invalider le cache de métadonnées quand un groupe change.
  sock.ev.on("groups.update", (updates) => {
    for (const u of updates) if (u.id) invalidateGroupMetadata(u.id);
  });
  sock.ev.on("group-participants.update", (update) => {
    if (update.id) invalidateGroupMetadata(update.id);
  });

  sock.ev.on("messages.upsert", async (m) => {
    for (const msg of m.messages) {
      const jid = msg.key?.remoteJid;
      const participant = msg.key?.participant;
      if (jid && jid !== "status@broadcast") knownContacts.add(jid);
      if (participant) knownContacts.add(participant);
      // Mémoriser (entrant ET sortant) pour permettre les renvois sur retry.
      if (msg.message) rememberMessage(msg.key, msg.message);
    }
    await handleUpsert(sock, m);
    await handleIncomingMessage({ sock, m, commandHandler });
  });

  sock.ev.on("messages.update", async (updates) => {
    await handleUpdate(sock, updates);
  });

  return sock;
}
