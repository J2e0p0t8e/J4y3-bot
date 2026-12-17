import { config } from "../config.js";

export default {
  name: "selfrespond",
  aliases: ["self", "autorespond"],
  description: "Active ou désactive la réponse du bot à ses propres commandes (utile pour les tests)",
  category: "Configuration",
  ownerOnly: true,
  async execute({ sock, msg, remoteJid, args }) {
    const action = args[0]?.toLowerCase();

    if (action === "on" || action === "enable" || action === "activer") {
      config.allowSelfResponse = true;
      await sock.sendMessage(
        remoteJid,
        { text: "✅ *Auto-réponse ACTIVÉE* : Le bot répondra désormais aussi aux commandes envoyées depuis votre propre compte." },
        { quoted: msg }
      );
    } else if (action === "off" || action === "disable" || action === "desactiver") {
      config.allowSelfResponse = false;
      await sock.sendMessage(
        remoteJid,
        { text: "🛑 *Auto-réponse DÉSACTIVÉE* : Le bot n'exécutera plus les commandes envoyées depuis son propre compte." },
        { quoted: msg }
      );
    } else {
      const statusText = config.allowSelfResponse ? "ACTIVÉ ✅" : "DÉSACTIVÉ 🛑";
      const usageText = 
        `⚙️ *STATUT AUTO-RÉPONSE :* ${statusText}\n\n` +
        `Pour modifier le mode de test :\n` +
        `• \`${config.prefix}self on\` : Activer l'auto-réponse à ses propres commandes\n` +
        `• \`${config.prefix}self off\` : Désactiver l'auto-réponse`;

      await sock.sendMessage(remoteJid, { text: usageText }, { quoted: msg });
    }
  }
};
