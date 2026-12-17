import { config } from "../config.js";
import { isOwner, authorizeUser, unauthorizeUser, getAuthorizedUsers } from "../services/authService.js";
import { log } from "../utils/logger.js";

export default {
  name: "authorize",
  aliases: ["autoriser", "autorize", "auth"],
  description: "Autorise un utilisateur à discuter avec le bot en message privé (DM)",
  category: "Sécurité & Accès",
  adminOnly: true,
  async execute({ sock, msg, remoteJid, args, sender }) {
    // Seul le propriétaire du bot peut exécuter cette commande
    if (!isOwner(sock, sender, msg)) {
      await sock.sendMessage(
        remoteJid,
        { text: "🚫 *Accès refusé :* Seul le propriétaire du bot peut accorder des autorisations DM." },
        { quoted: msg }
      );
      return;
    }

    const subAction = args[0]?.toLowerCase();

    // 1. Lister les utilisateurs autorisés
    if (subAction === "list" || subAction === "liste") {
      const users = getAuthorizedUsers();
      if (users.length === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: "ℹ️ Aucun utilisateur tiers n'est actuellement autorisé en DM (seul le propriétaire y a accès)." },
          { quoted: msg }
        );
        return;
      }

      let listText = `📋 *UTILISATEURS AUTORISÉS EN PRIVÉ (${users.length}) :*\n\n`;
      users.forEach((u, i) => {
        listText += `${i + 1}. \`${u}\`\n`;
      });
      listText += `\n💡 _Utilisez \`${config.prefix}unauthorize <numero>\` pour retirer un accès._`;

      await sock.sendMessage(remoteJid, { text: listText }, { quoted: msg });
      return;
    }

    // 2. Déterminer l'utilisateur cible : soit le contact du DM actif, soit mention/argument
    let targetUser = null;

    const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
    if (contextInfo?.mentionedJid && contextInfo.mentionedJid.length > 0) {
      targetUser = contextInfo.mentionedJid[0];
    } else if (contextInfo?.participant) {
      targetUser = contextInfo.participant;
    } else if (args[0] && args[0].replace(/\D/g, "").length >= 6) {
      targetUser = `${args[0].replace(/\D/g, "")}@s.whatsapp.net`;
    } else if (!remoteJid.endsWith("@g.us")) {
      // Si nous sommes dans une discussion privée 1-à-1, la cible est l'interlocuteur
      targetUser = remoteJid;
    }

    if (!targetUser) {
      await sock.sendMessage(
        remoteJid,
        { 
          text: `⚠️ *Usage incorrect :*\n` +
                `• Tapez \`${config.prefix}authorize\` directement dans le DM de la personne.\n` +
                `• Ou tapez \`${config.prefix}authorize <numero_telephone>\` (ex: \`${config.prefix}authorize 22900000000\`).`
        },
        { quoted: msg }
      );
      return;
    }

    const authorizedId = authorizeUser(targetUser);
    const targetHandle = targetUser.split("@")[0];

    const confirmationText = 
      `✅ *ACCÈS DM AUTORISÉ !* 🔓\n\n` +
      `👤 *Utilisateur :* @${targetHandle}\n` +
      `🔑 *Identifiant :* \`${authorizedId}\`\n\n` +
      `Cet utilisateur peut désormais exécuter des commandes et discuter librement avec le bot en privé.`;

    await sock.sendMessage(
      remoteJid,
      { text: confirmationText, mentions: [targetUser] },
      { quoted: msg }
    );

    log.success(`Utilisateur ${targetUser} autorisé en DM par ${sender}`);
  }
};
