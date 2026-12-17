import { config } from "../config.js";

export default {
  name: "echo",
  aliases: ["repeat", "say"],
  description: "Répète le texte fourni par l'utilisateur",
  category: "Utilitaires",
  async execute({ sock, msg, remoteJid, args }) {
    if (!args.length) {
      await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Veuillez fournir du texte à répéter. Exemple: \`${config.prefix}echo Bonjour Th3-H4ck-b0T !\`` },
        { quoted: msg }
      );
      return;
    }

    const textToEcho = args.join(" ");
    await sock.sendMessage(remoteJid, { text: `🗣️ ${textToEcho}` }, { quoted: msg });
  }
};
