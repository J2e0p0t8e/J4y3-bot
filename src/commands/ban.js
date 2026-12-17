import { log } from "../utils/logger.js";
import { getGroupMetadata, getAdminJids, isGroupAdmin, isBotAdmin, jidMatchesAny } from "../utils/group.js";

export default {
  name: "ban",
  aliases: ["expulser", "kick", "remove"],
  description: "Bannit (expulse) un membre du groupe en le taguant ou en répondant à son message",
  category: "Administration Groupe",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, sender }) {
    if (!remoteJid.endsWith("@g.us")) {
      return await sock.sendMessage(remoteJid, { text: "⚠️ Cette commande doit être utilisée dans un groupe WhatsApp." }, { quoted: msg });
    }

    try {
      const metadata = await getGroupMetadata(sock, remoteJid);
      if (!metadata) {
        return await sock.sendMessage(remoteJid, { text: "❌ Impossible de lire les informations du groupe." }, { quoted: msg });
      }

      // Sécurité défensive (le handler gère déjà l'accès, mais on double-verrouille).
      if (!isGroupAdmin(metadata, sender)) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seuls les administrateurs peuvent utiliser !ban." }, { quoted: msg });
      }

      if (!isBotAdmin(sock, metadata)) {
        return await sock.sendMessage(remoteJid, { text: "❌ Le bot doit être ADMINISTRATEUR du groupe pour bannir." }, { quoted: msg });
      }

      // Cible : mention ou réponse.
      const contextInfo =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo;

      let targetJid = contextInfo?.mentionedJid?.[0] || contextInfo?.participant || null;

      if (!targetJid) {
        return await sock.sendMessage(remoteJid, { text: "⚠️ Mentionnez un utilisateur (`!ban @user`) ou répondez à l'un de ses messages avec `!ban`." }, { quoted: msg });
      }

      if (jidMatchesAny(targetJid, [sock.user?.id, sock.user?.lid].filter(Boolean))) {
        return await sock.sendMessage(remoteJid, { text: "⚠️ Impossible de bannir le bot lui-même !" }, { quoted: msg });
      }

      if (isGroupAdmin(metadata, targetJid)) {
        return await sock.sendMessage(remoteJid, { text: "⚠️ Impossible de bannir un administrateur du groupe." }, { quoted: msg });
      }

      await sock.groupParticipantsUpdate(remoteJid, [targetJid], "remove");

      await sock.sendMessage(remoteJid, {
        text: `🚫 *MEMBRE BANNI*\n\n👤 *Utilisateur :* @${targetJid.split("@")[0]}\n🛡️ *Expulsé par :* @${sender.split("@")[0]}`,
        mentions: [targetJid, sender],
      }, { quoted: msg });

      log.success(`Utilisateur ${targetJid} banni de ${remoteJid} par ${sender}`);
    } catch (error) {
      log.error("Erreur lors du bannissement:", error);
      await sock.sendMessage(remoteJid, { text: "❌ Échec du bannissement. Vérifiez que le bot est bien ADMINISTRATEUR du groupe." }, { quoted: msg });
    }
  }
};
