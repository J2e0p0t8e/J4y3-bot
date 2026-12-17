import { log } from "../utils/logger.js";
import { getGroupMetadata, isGroupAdmin } from "../utils/group.js";

export default {
  name: "lock",
  aliases: ["fermer", "close"],
  description: "Verrouille le groupe (seuls les administrateurs peuvent envoyer des messages)",
  category: "Administration Groupe",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, sender }) {
    if (!remoteJid.endsWith("@g.us")) {
      return await sock.sendMessage(remoteJid, { text: "⚠️ Cette commande doit être utilisée dans un groupe WhatsApp." }, { quoted: msg });
    }

    try {
      const metadata = await getGroupMetadata(sock, remoteJid);
      if (!metadata || !isGroupAdmin(metadata, sender)) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seuls les administrateurs peuvent verrouiller la discussion." }, { quoted: msg });
      }

      await sock.groupSettingUpdate(remoteJid, "announcement");
      await sock.sendMessage(remoteJid, { text: "🔒 *Le groupe a été verrouillé.* Seuls les administrateurs peuvent désormais écrire." }, { quoted: msg });
      log.success(`Groupe ${remoteJid} verrouillé par ${sender}`);
    } catch (error) {
      log.error("Erreur lors du verrouillage:", error);
      await sock.sendMessage(remoteJid, { text: "❌ Échec du verrouillage. Vérifiez que le bot est ADMINISTRATEUR du groupe." }, { quoted: msg });
    }
  }
};
