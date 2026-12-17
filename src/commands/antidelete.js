import { config } from "../config.js";
import { addFocus, removeFocus, clearFocus, getFocusList, getDeletedHistory, getLastDeletedMessage } from "../services/antidelete.js";

export default {
  name: "antidelete",
  aliases: ["antidel", "antidelstatut", "snipe", "deleted", "del"],
  description: "Système complet de contrôle de l'Anti-Suppression (Messages & Statuts)",
  category: "Utilitaires & Sécurité",
  ownerOnly: true, // Outil de surveillance : contrôle et consultation réservés au propriétaire.
  async execute({ sock, msg, remoteJid, args, body }) {
    const action = args[0]?.toLowerCase();
    const subAction = args[1]?.toLowerCase();
    const target = args[2];

    // Commande rapide /antidelstatut ou !antidelstatut
    if (body.toLowerCase().includes("antidelstatut")) {
      const mode = args[0]?.toLowerCase();
      if (mode === "on" || mode === "activer") {
        config.antiDeleteStatusEnabled = true;
        return await sock.sendMessage(remoteJid, { text: "📸 *Anti-Delete Statuts : ACTIVÉ ✅*\nLes statuts supprimés avant 24h seront récupérés." }, { quoted: msg });
      } else if (mode === "off" || mode === "desactiver") {
        config.antiDeleteStatusEnabled = false;
        return await sock.sendMessage(remoteJid, { text: "📸 *Anti-Delete Statuts : DÉSACTIVÉ ❌*" }, { quoted: msg });
      } else {
        config.antiDeleteStatusEnabled = !config.antiDeleteStatusEnabled;
        return await sock.sendMessage(remoteJid, { text: `📸 *Anti-Delete Statuts :* ${config.antiDeleteStatusEnabled ? "ACTIVÉ ✅" : "DÉSACTIVÉ ❌"}` }, { quoted: msg });
      }
    }

    // 1. Gestion des statuts supprimés : !antidelete statut on/off
    if (action === "statut" || action === "status") {
      if (subAction === "on") {
        config.antiDeleteStatusEnabled = true;
        return await sock.sendMessage(remoteJid, { text: "📸 *Anti-Delete Statuts : ACTIVÉ ✅*\nLes statuts supprimés par vos contacts seront récupérés et transférés en privé." }, { quoted: msg });
      } else if (subAction === "off") {
        config.antiDeleteStatusEnabled = false;
        return await sock.sendMessage(remoteJid, { text: "📸 *Anti-Delete Statuts : DÉSACTIVÉ ❌*\nLes statuts supprimés seront ignorés pour ne pas encombrer la discussion." }, { quoted: msg });
      } else {
        return await sock.sendMessage(remoteJid, { text: `📸 *Anti-Delete Statuts :* ${config.antiDeleteStatusEnabled ? "ACTIVÉ ✅" : "DÉSACTIVÉ ❌"}\nUsage: \`${config.prefix}antidelete statut on|off\`` }, { quoted: msg });
      }
    }

    // 2. Gestion de la skip list par groupe : !antidelete skip add/remove/list/clear <id>
    if (action === "skip") {
      if (!Array.isArray(config.antiDeleteSkipGroups)) config.antiDeleteSkipGroups = [];

      if (subAction === "add") {
        const jidToAdd = target || remoteJid;
        if (!jidToAdd.endsWith("@g.us")) {
          return await sock.sendMessage(remoteJid, { text: "❌ Veuillez spécifier un JID de groupe valide (ex: `120363xxx@g.us`)." }, { quoted: msg });
        }
        if (!config.antiDeleteSkipGroups.includes(jidToAdd)) {
          config.antiDeleteSkipGroups.push(jidToAdd);
        }
        return await sock.sendMessage(remoteJid, { text: `✅ Groupe ajouté à la liste d'ignorance anti-delete :\n\`${jidToAdd}\`` }, { quoted: msg });
      } else if (subAction === "remove" || subAction === "del") {
        const jidToDel = target || remoteJid;
        config.antiDeleteSkipGroups = config.antiDeleteSkipGroups.filter(j => j !== jidToDel);
        return await sock.sendMessage(remoteJid, { text: `✅ Groupe retiré de la liste d'ignorance :\n\`${jidToDel}\`` }, { quoted: msg });
      } else if (subAction === "list") {
        const list = config.antiDeleteSkipGroups.length > 0 ? config.antiDeleteSkipGroups.map(j => `• \`${j}\``).join("\n") : "Aucun groupe ignoré.";
        return await sock.sendMessage(remoteJid, { text: `📋 *GROUPES IGNORÉS PAR L'ANTI-DELETE :*\n\n${list}` }, { quoted: msg });
      } else if (subAction === "clear") {
        config.antiDeleteSkipGroups = [];
        return await sock.sendMessage(remoteJid, { text: "🧹 Liste des groupes ignorés vidée." }, { quoted: msg });
      } else {
        return await sock.sendMessage(remoteJid, { text: `Usage Skip List :\n• \`${config.prefix}antidelete skip add [jid]\`\n• \`${config.prefix}antidelete skip remove [jid]\`\n• \`${config.prefix}antidelete skip list\`\n• \`${config.prefix}antidelete skip clear\`` }, { quoted: msg });
      }
    }

    // 3. Gestion du Focus Cible : !antidelete focus add/remove/list/off <jid>
    if (action === "focus") {
      if (subAction === "add") {
        if (!target) return await sock.sendMessage(remoteJid, { text: "❌ Précisez un numéro ou un JID." }, { quoted: msg });
        addFocus(target);
        return await sock.sendMessage(remoteJid, { text: `🎯 Cible ajoutée au focus anti-delete : \`${target}\`` }, { quoted: msg });
      } else if (subAction === "remove" || subAction === "del") {
        if (!target) return await sock.sendMessage(remoteJid, { text: "❌ Précisez un numéro ou un JID." }, { quoted: msg });
        removeFocus(target);
        return await sock.sendMessage(remoteJid, { text: `🎯 Cible retirée du focus : \`${target}\`` }, { quoted: msg });
      } else if (subAction === "list") {
        const list = getFocusList().length > 0 ? getFocusList().map(j => `• \`${j}\``).join("\n") : "Aucune cible (Tous les messages sont surveillés).";
        return await sock.sendMessage(remoteJid, { text: `🎯 *CIBLES FOCUS ANTI-DELETE :*\n\n${list}` }, { quoted: msg });
      } else if (subAction === "off" || subAction === "clear") {
        clearFocus();
        return await sock.sendMessage(remoteJid, { text: "🧹 Focus anti-delete vidé. Le bot surveille à nouveau tout le monde." }, { quoted: msg });
      }
    }

    // 4. Activer / Désactiver l'Anti-Delete global
    if (action === "on" || action === "activer") {
      config.antiDeleteEnabled = true;
      return await sock.sendMessage(remoteJid, { text: "✅ *Anti-Delete ACTIVÉ !*\nTous les messages supprimés seront interceptés et envoyés en privé." }, { quoted: msg });
    } else if (action === "off" || action === "desactiver") {
      config.antiDeleteEnabled = false;
      return await sock.sendMessage(remoteJid, { text: "🛑 *Anti-Delete DÉSACTIVÉ !*" }, { quoted: msg });
    }

    // 5. Historique récent dans ce salon (!deleted list ou !antidelete list)
    if (action === "list" || action === "historique") {
      const history = getDeletedHistory(remoteJid);
      if (history.length === 0) {
        return await sock.sendMessage(remoteJid, { text: "ℹ️ Aucun message supprimé n'a été enregistré récemment dans ce salon." }, { quoted: msg });
      }

      let listText = `🗑️ *HISTORIQUE DES MESSAGES SUPPRIMÉS (Derniers ${history.length}) :*\n\n`;
      history.forEach((item, index) => {
        const senderTag = `@${item.from.split("@")[0]}`;
        const time = new Date(item.timestamp * 1000).toLocaleTimeString("fr-FR");
        const preview = item.content ? `"${item.content.slice(0, 50)}..."` : `[${item.type}]`;
        listText += `${index + 1}. ${senderTag} à ${time} ➜ ${preview}\n`;
      });
      listText += `\n💡 _Tapez \`${config.prefix}deleted\` pour voir le tout dernier message supprimé._`;

      const mentions = history.map(h => h.from);
      return await sock.sendMessage(remoteJid, { text: listText, mentions }, { quoted: msg });
    }

    // 6. Afficher le tout dernier message supprimé dans ce chat
    const lastDeleted = getLastDeletedMessage(remoteJid);
    if (!lastDeleted) {
      return await sock.sendMessage(
        remoteJid,
        {
          text: `🗑️ *PANNEAU ANTI-DELETE*\n\n` +
                `📊 *État actuel :*\n` +
                `• Messages : ${config.antiDeleteEnabled ? "ACTIVÉ ✅" : "DÉSACTIVÉ ❌"}\n` +
                `• Statuts : ${config.antiDeleteStatusEnabled ? "ACTIVÉ ✅" : "DÉSACTIVÉ ❌"}\n\n` +
                `📌 *Commandes disponibles :*\n` +
                `• \`${config.prefix}antidelete on / off\` : Active ou coupe la récupération\n` +
                `• \`${config.prefix}antidelete statut on / off\` : Active la récupération des statuts\n` +
                `• \`${config.prefix}antidelete skip add|remove|list|clear\` : Ignorer un groupe\n` +
                `• \`${config.prefix}antidelete focus add|remove|list|off\` : Cibler un contact\n` +
                `• \`${config.prefix}antidelete list\` : Historique des suppressions dans ce salon`
        },
        { quoted: msg }
      );
    }

    // Si un message supprimé existe, le renvoyer
    if (lastDeleted.report) {
      if (lastDeleted.media) {
        if (lastDeleted.type === "imageMessage") {
          return await sock.sendMessage(remoteJid, { image: lastDeleted.media, caption: lastDeleted.report }, { quoted: msg });
        } else if (lastDeleted.type === "videoMessage") {
          return await sock.sendMessage(remoteJid, { video: lastDeleted.media, caption: lastDeleted.report }, { quoted: msg });
        } else if (lastDeleted.type === "audioMessage") {
          await sock.sendMessage(remoteJid, { audio: lastDeleted.media, mimetype: "audio/mp4", ptt: true }, { quoted: msg });
          return await sock.sendMessage(remoteJid, { text: lastDeleted.report }, { quoted: msg });
        } else if (lastDeleted.type === "stickerMessage") {
          await sock.sendMessage(remoteJid, { sticker: lastDeleted.media }, { quoted: msg });
          return await sock.sendMessage(remoteJid, { text: lastDeleted.report }, { quoted: msg });
        }
      }
      return await sock.sendMessage(remoteJid, { text: lastDeleted.report }, { quoted: msg });
    }
  }
};
