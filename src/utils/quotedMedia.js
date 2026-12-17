import { downloadMediaMessage } from "@whiskeysockets/baileys";
import pino from "pino";

const silentLogger = pino({ level: "silent" });

/**
 * Construit un payload sock.sendMessage à partir du message cité (texte ou
 * média). Gère le dépaquetage viewOnce et télécharge le média de façon
 * robuste (reuploadRequest si l'URL a expiré).
 *
 * @returns {Promise<{ payload: object }|{ error: string }>}
 */
export async function buildPayloadFromQuoted(sock, msg) {
  const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
  const quoted = contextInfo?.quotedMessage;
  if (!quoted) {
    return { error: "Répondez au message (texte, photo, vidéo, audio) à programmer." };
  }

  let type = Object.keys(quoted)[0];
  let container = quoted;
  if (["viewOnceMessageV2", "viewOnceMessage", "viewOnceMessageV2Extension"].includes(type)) {
    container = quoted[type].message;
    type = Object.keys(container)[0];
  }

  const fakeMsg = {
    key: { remoteJid: msg.key.remoteJid, id: contextInfo.stanzaId, participant: contextInfo.participant || null },
    message: container,
  };
  const dlOpts = { logger: silentLogger, reuploadRequest: sock.updateMediaMessage };

  try {
    switch (type) {
      case "conversation":
        return { payload: { text: container.conversation } };
      case "extendedTextMessage":
        return { payload: { text: container.extendedTextMessage.text } };
      case "imageMessage": {
        const buffer = await downloadMediaMessage(fakeMsg, "buffer", {}, dlOpts);
        return { payload: { image: buffer, caption: container.imageMessage.caption || "" } };
      }
      case "videoMessage": {
        const buffer = await downloadMediaMessage(fakeMsg, "buffer", {}, dlOpts);
        return { payload: { video: buffer, caption: container.videoMessage.caption || "" } };
      }
      case "audioMessage": {
        const buffer = await downloadMediaMessage(fakeMsg, "buffer", {}, dlOpts);
        return { payload: { audio: buffer, mimetype: container.audioMessage.mimetype || "audio/mpeg", ptt: !!container.audioMessage.ptt } };
      }
      default:
        return { error: `Type de message non supporté pour la programmation : ${type}` };
    }
  } catch (err) {
    return { error: `Impossible de récupérer le média cité (${err.message}).` };
  }
}
