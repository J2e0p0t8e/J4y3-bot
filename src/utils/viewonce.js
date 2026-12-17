import { downloadMediaMessage } from "@whiskeysockets/baileys";
import pino from "pino";
import { log } from "./logger.js";

const silentLogger = pino({ level: "silent" });
const MEDIA_KEY_RE = /^(image|video|audio|document|ptv)Message$/i;

/**
 * Parcourt récursivement un objet message pour détecter une Vue Unique,
 * qu'elle soit encapsulée (viewOnceMessage*) ou en inline (flag viewOnce).
 * @returns {{ mediaType: string, mediaParent: object }|null}
 */
export function findViewOnce(message, depth = 0) {
  if (!message || typeof message !== "object" || depth > 10) return null;

  for (const [key, value] of Object.entries(message)) {
    if (!value || typeof value !== "object") continue;

    // 1. Wrapper explicite viewOnce*
    if (key.toLowerCase().includes("viewonce")) {
      if (value.message && typeof value.message === "object") {
        const inner = findViewOnce(value.message, depth + 1);
        if (inner) return inner;
        const mediaType = Object.keys(value.message).find((k) => MEDIA_KEY_RE.test(k));
        if (mediaType) return { mediaType, mediaParent: value.message };
      }
      const directType = Object.keys(value).find((k) => MEDIA_KEY_RE.test(k));
      if (directType) return { mediaType: directType, mediaParent: value };
    }

    // 2. Média direct portant le flag viewOnce
    if (MEDIA_KEY_RE.test(key)) {
      const vo = value.viewOnce;
      if (vo === true || vo === 1 || value.isViewOnce === true || String(vo).toLowerCase() === "true") {
        return { mediaType: key, mediaParent: message };
      }
    }

    // 3. Récursion
    const next = value.message && typeof value.message === "object" ? value.message : value;
    const found = findViewOnce(next, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Clé de déduplication stable d'un média (mediaKey en base64). */
export function mediaKeyOf(mediaParent, mediaType) {
  return mediaParent?.[mediaType]?.mediaKey?.toString("base64") || null;
}

/**
 * Télécharge le média d'une Vue Unique en buffer.
 * Tente d'abord sur le message dépaqueté, puis retombe sur le message brut.
 */
export async function downloadViewOnce(sock, msg, mediaParent) {
  const opts = { logger: silentLogger, reuploadRequest: sock.updateMediaMessage };
  try {
    const dlMsg = mediaParent ? { ...msg, message: mediaParent } : msg;
    return await downloadMediaMessage(dlMsg, "buffer", {}, opts);
  } catch (firstErr) {
    log.warn(`[VIEW-ONCE] Téléchargement dépaqueté échoué, essai brut: ${firstErr.message}`);
    return await downloadMediaMessage(msg, "buffer", {}, opts);
  }
}

/**
 * Envoie un buffer média sur WhatsApp en choisissant le bon type de payload.
 * @param {Function} send Fonction d'envoi (jid, payload, options) => Promise.
 */
export async function sendMediaBuffer(send, jid, mediaType, buffer, caption, options = {}) {
  const type = mediaType.toLowerCase();
  if (type.includes("image")) {
    await send(jid, { image: buffer, caption }, options);
  } else if (type.includes("video") || type.includes("ptv")) {
    await send(jid, { video: buffer, caption }, options);
  } else if (type.includes("audio")) {
    await send(jid, { audio: buffer, mimetype: "audio/mpeg", ptt: true }, options);
    if (caption) await send(jid, { text: caption }, options);
  } else {
    await send(jid, {
      document: buffer,
      mimetype: "application/octet-stream",
      fileName: "view_once_media",
      caption,
    }, options);
  }
}
