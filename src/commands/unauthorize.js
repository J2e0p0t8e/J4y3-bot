import { config } from "../config.js";
import { isOwner, unauthorizeUser } from "../services/authService.js";
import { log } from "../utils/logger.js";

export default {
  name: "unauthorize",
  aliases: ["deautoriser", "revokeauth", "unauth"],
  description: "Révoque l'autorisation d'un utilisateur pour les discussions privées (DM)",
  category: "Sécurité & Accès",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, args, sender }) {
    if (!isOwner(sock, sender, msg)) {
      await sock.sendMessage(
        remoteJid,
        { text: "🚫 *Accès refusé :* Seul le propriétaire du bot peut révoquer des autorisations." },
        { quoted: msg }
      );
      return;
    }

    let targetUser = null;
    const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
    if (contextInfo?.mentionedJid && contextInfo.mentionedJid.length > 0) {
      targetUser = contextInfo.mentionedJid[0];
    } else if (contextInfo?.participant) {
      targetUser = contextInfo.participant;
    } else if (args[0] && args[0].replace(/\D/g, "").length >= 6) {
      targetUser = `${args[0].replace(/\D/g, "")}@s.whatsapp.net`;
    } else if (!remoteJid.endsWith("@g.us")) {
      targetUser = remoteJid;
    }

    if (!targetUser) {
      await sock.sendMessage(
        remoteJid,
        { text: `⚠️ *Usage :* \`${config.prefix}unauthorize <numero>\` ou tapez la commande dans le DM de la personne.` },
        { quoted: msg }
      );
      return;
    }

    unauthorizeUser(targetUser);
    const targetHandle = targetUser.split("@")[0];

    await sock.sendMessage(
      remoteJid,
      { 
        text: `🛑 *ACCÈS DM RÉVOQUÉ*\n\nL'utilisateur @${targetHandle} ne peut plus interagir avec le bot en privé.`,
        mentions: [targetUser]
      },
      { quoted: msg }
    );

    log.warn(`Accès DM révoqué pour ${targetUser} par ${sender}`);
  }
};
