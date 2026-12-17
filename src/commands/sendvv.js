import { downloadMediaMessage } from "@whiskeysockets/baileys";
import pino from "pino";
import { log } from "../utils/logger.js";

export default {
  name: "sendvv",
  aliases: ["makevv", "forcevv"],
  description: "Force le bot à envoyer une image ou vidéo en Vue Unique à un numéro précis ou dans le chat actuel.",
  usage: "!sendvv [numéro] (en répondant à une image/vidéo)",
  category: "Utilitaires & Sécurité",
  adminOnly: false,
  ownerOnly: true, // Seul le Maître Suprême peut utiliser le bot comme proxy
  async execute({ sock, msg, remoteJid, args, body }) {
    const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
    const quoted = contextInfo?.quotedMessage;

    if (!quoted) {
      return await sock.sendMessage(remoteJid, { text: "❌ Veuillez répondre à l'image ou la vidéo que vous souhaitez transformer en Vue Unique." }, { quoted: msg });
    }

    const type = Object.keys(quoted)[0];
    if (type !== "imageMessage" && type !== "videoMessage") {
      return await sock.sendMessage(remoteJid, { text: "❌ Le message cité doit être une image ou une vidéo." }, { quoted: msg });
    }

    let targetJid = remoteJid;
    
    // Si un numéro est fourni en argument (ex: !sendvv 22900000000)
    if (args.length > 0) {
      let num = args[0].replace(/\D/g, "");
      if (num.length > 5) {
        targetJid = `${num}@s.whatsapp.net`;
      }
    }

    try {
      await sock.sendMessage(remoteJid, { react: { text: "⏳", key: msg.key } });

      const fakeMsg = {
        key: {
          remoteJid: remoteJid,
          id: contextInfo.stanzaId
        },
        message: quoted
      };

      const buffer = await downloadMediaMessage(
        fakeMsg,
        "buffer",
        {},
        { 
          logger: pino({ level: "silent" }),
          reuploadRequest: sock.updateMediaMessage
        }
      );

      const caption = args.slice(1).join(" ") || quoted[type].caption || "";

      if (type === "imageMessage") {
        await sock.sendMessage(targetJid, { image: buffer, caption: caption, viewOnce: true });
      } else {
        await sock.sendMessage(targetJid, { video: buffer, caption: caption, viewOnce: true });
      }

      await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } });
      
      if (targetJid !== remoteJid) {
          await sock.sendMessage(remoteJid, { text: `✅ Vue Unique envoyée avec succès au numéro : +${targetJid.split('@')[0]}` }, { quoted: msg });
      }

      log.success(`[SEND-VV] Vue unique envoyée à ${targetJid}`);
    } catch (error) {
      log.error("[SEND-VV] Erreur :", error.message);
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      await sock.sendMessage(remoteJid, { text: "❌ Échec de la création de la Vue Unique." }, { quoted: msg });
    }
  }
};
