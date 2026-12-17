import { config } from "../config.js";
import { setGroupOpened, isGroupOpened } from "../services/groupMode.js";
import { getGroupMetadata, isGroupAdmin } from "../utils/group.js";
import { log } from "../utils/logger.js";

export default {
  name: "close-group",
  aliases: ["closegroup", "close-mode", "group-close"],
  description: "Désactive les fonctionnalités et commandes spéciales dans le groupe",
  category: "Administration Groupe",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, sender }) {
    if (!remoteJid.endsWith("@g.us")) {
      return await sock.sendMessage(remoteJid, { text: "⚠️ Cette commande doit être utilisée dans un groupe WhatsApp." }, { quoted: msg });
    }

    try {
      const metadata = await getGroupMetadata(sock, remoteJid);
      if (!metadata || !isGroupAdmin(metadata, sender)) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seuls les administrateurs peuvent désactiver ce mode." }, { quoted: msg });
      }

      if (!isGroupOpened(remoteJid)) {
        return await sock.sendMessage(remoteJid, { text: "ℹ️ Le mode *Open Group* est déjà inactif dans ce groupe." }, { quoted: msg });
      }

      setGroupOpened(remoteJid, false);
      await sock.sendMessage(remoteJid, {
        text:
          `🔒 *MODE OPEN-GROUP DÉSACTIVÉ !*\n\n` +
          `Les commandes spéciales de ce mode sont désactivées.\n\n` +
          `💡 _\`${config.prefix}open-group\` pour réactiver._`,
      }, { quoted: msg });
      log.success(`Mode open-group désactivé pour ${remoteJid} par ${sender}`);
    } catch (error) {
      log.error("Erreur désactivation open-group:", error);
      await sock.sendMessage(remoteJid, { text: "❌ Une erreur est survenue lors de la désactivation du mode open-group." }, { quoted: msg });
    }
  }
};
