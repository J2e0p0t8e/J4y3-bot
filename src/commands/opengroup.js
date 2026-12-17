import { config } from "../config.js";
import { setGroupOpened, isGroupOpened } from "../services/groupMode.js";
import { getGroupMetadata, isGroupAdmin } from "../utils/group.js";
import { log } from "../utils/logger.js";

export default {
  name: "open-group",
  aliases: ["opengroup", "open-mode", "group-open"],
  description: "Active les fonctionnalités et commandes spéciales dans le groupe",
  category: "Administration Groupe",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, sender }) {
    if (!remoteJid.endsWith("@g.us")) {
      return await sock.sendMessage(remoteJid, { text: "⚠️ Cette commande doit être utilisée dans un groupe WhatsApp." }, { quoted: msg });
    }

    try {
      const metadata = await getGroupMetadata(sock, remoteJid);
      if (!metadata || !isGroupAdmin(metadata, sender)) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seuls les administrateurs peuvent activer ce mode." }, { quoted: msg });
      }

      if (isGroupOpened(remoteJid)) {
        return await sock.sendMessage(remoteJid, { text: "ℹ️ Le mode *Open Group* est déjà actif dans ce groupe." }, { quoted: msg });
      }

      setGroupOpened(remoteJid, true);
      await sock.sendMessage(remoteJid, {
        text:
          `🔓 *MODE OPEN-GROUP ACTIVÉ !* 🚀\n\n` +
          `Les commandes spéciales réservées à ce mode sont débloquées.\n\n` +
          `💡 _\`${config.prefix}menu\` pour la liste des commandes._\n` +
          `🔒 _\`${config.prefix}close-group\` pour désactiver._`,
      }, { quoted: msg });
      log.success(`Mode open-group activé pour ${remoteJid} par ${sender}`);
    } catch (error) {
      log.error("Erreur activation open-group:", error);
      await sock.sendMessage(remoteJid, { text: "❌ Une erreur est survenue lors de l'activation du mode open-group." }, { quoted: msg });
    }
  }
};
