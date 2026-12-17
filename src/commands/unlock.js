import { log } from "../utils/logger.js";
import { getGroupMetadata, isGroupAdmin } from "../utils/group.js";

export default {
  name: "unlock",
  aliases: ["ouvrir"],
  description: "Déverrouille le groupe pour permettre à tous les membres de discuter",
  category: "Administration Groupe",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, sender }) {
    if (!remoteJid.endsWith("@g.us")) {
      return await sock.sendMessage(remoteJid, { text: "⚠️ Cette commande doit être utilisée dans un groupe WhatsApp." }, { quoted: msg });
    }

    try {
      const metadata = await getGroupMetadata(sock, remoteJid);
      if (!metadata || !isGroupAdmin(metadata, sender)) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seuls les administrateurs peuvent ré-ouvrir la discussion." }, { quoted: msg });
      }

      await sock.groupSettingUpdate(remoteJid, "not_announcement");
      await sock.sendMessage(remoteJid, { text: "🔓 *Le groupe a été déverrouillé !* Tous les membres peuvent à nouveau écrire." }, { quoted: msg });
      log.success(`Groupe ${remoteJid} déverrouillé par ${sender}`);
    } catch (error) {
      log.error("Erreur lors du déverrouillage:", error);
      await sock.sendMessage(remoteJid, { text: "❌ Échec du déverrouillage. Vérifiez que le bot est ADMINISTRATEUR du groupe." }, { quoted: msg });
    }
  }
};
