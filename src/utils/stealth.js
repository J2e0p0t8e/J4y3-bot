import { config } from "../config.js";
import { log } from "./logger.js";

/**
 * Pause asynchrone (sleep)
 */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Génère un délai aléatoire en millisecondes avec distribution uniforme
 */
export function getRandomDelay(min = config.minHumanDelayMs || 1800, max = config.maxHumanDelayMs || 4200) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Calcule un délai de frappe réaliste basé sur la longueur du texte ou le type de média
 */
function calculateHumanTypingDuration(payload) {
  if (!config.enableHumanDelays) return 0;

  // Si c'est un message audio / vocal
  if (payload.audio) {
    return Math.floor(Math.random() * 1500) + 1500; // 1.5s à 3s
  }

  // Si c'est un média (image / vidéo / document)
  if (payload.image || payload.video || payload.document || payload.sticker) {
    return Math.floor(Math.random() * 1200) + 1800; // 1.8s à 3s
  }

  // Si c'est du texte brut ou une commande
  const text = typeof payload.text === "string" ? payload.text : "";
  const chars = text.length;

  // Vitesse de frappe simulée : ~25ms à 45ms par caractère
  const typingTime = Math.min(Math.max(chars * 35, 1200), 4500);
  const jitter = Math.floor(Math.random() * 800) - 400; // +/- 400ms de variabilité

  return Math.max(1000, typingTime + jitter);
}

/**
 * FILE D'ATTENTE SÉQUENTIELLE ANTI-BAN (Outbound Message Queue)
 * Garantit qu'aucun message n'est envoyé en rafale ou simultanément.
 * Chaque envoi est espacé par des délais humains aléatoires.
 */
class OutboundMessageQueue {
  constructor() {
    this.queue = [];
    this.isProcessing = false;
    this.recentSentKeys = new Set();
    this.MAX_RECENT_KEYS = 500;
  }

  /**
   * Ajoute un message à la file d'attente sécurisée
   */
  async enqueue(sock, targetJid, payload, options = {}) {
    if (!sock || !targetJid || !payload) return null;

    return new Promise((resolve, reject) => {
      this.queue.push({
        sock,
        targetJid,
        payload,
        options,
        resolve,
        reject,
        queuedAt: Date.now()
      });

      if (!this.isProcessing) {
        this.processQueue();
      }
    });
  }

  /**
   * Traitement séquentiel un par un avec délais humains
   */
  async processQueue() {
    if (this.queue.length === 0) {
      this.isProcessing = false;
      return;
    }

    this.isProcessing = true;
    const task = this.queue.shift();
    const { sock, targetJid, payload, options, resolve, reject } = task;

    try {
      // 1. Calcul du délai de frappe / préparation
      const typingDuration = calculateHumanTypingDuration(payload);

      if (config.enableHumanDelays && typingDuration > 0) {
        const presenceType = payload.audio ? "recording" : "composing";

        try {
          await sock.sendPresenceUpdate(presenceType, targetJid);
        } catch {}

        await sleep(typingDuration);

        try {
          await sock.sendPresenceUpdate("paused", targetJid);
        } catch {}
      }

      // 2. Envoi réel du message
      const response = await sock.sendMessage(targetJid, payload, options);
      resolve(response);

      // 3. Pause inter-messages aléatoire pour éviter les détections de cadence fixe
      const cooldownJitter = Math.floor(Math.random() * 1200) + 800; // 800ms à 2000ms
      await sleep(cooldownJitter);

    } catch (error) {
      log.error(`[QUEUE ANTI-BAN] Erreur lors de l'envoi sécurisé vers ${targetJid}:`, error.message || error);
      reject(error);
    } finally {
      // Poursuivre le traitement du message suivant dans la file
      setTimeout(() => this.processQueue(), 50);
    }
  }

  /**
   * Vérifie et enregistre un identifiant pour éviter les doublons en rafale
   */
  isDuplicate(key) {
    if (!key) return false;
    if (this.recentSentKeys.has(key)) return true;

    this.recentSentKeys.add(key);
    if (this.recentSentKeys.size > this.MAX_RECENT_KEYS) {
      const first = this.recentSentKeys.values().next().value;
      this.recentSentKeys.delete(first);
    }
    return false;
  }
}

// Instance globale unique de la file d'envoi
export const outboundQueue = new OutboundMessageQueue();

/**
 * Fonction publique d'envoi sécurisé avec file d'attente et anti-ban
 */
export async function sendWithHumanDelay(sock, targetJid, payload, options = {}) {
  return outboundQueue.enqueue(sock, targetJid, payload, options);
}
