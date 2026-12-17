import { config } from "../config.js";

export default {
  name: "info",
  description: "Affiche les informations système du bot Th3-H4ck-b0T",
  category: "Système",
  async execute({ sock, msg, remoteJid }) {
    const memory = process.memoryUsage();
    const ramUsed = (memory.heapUsed / 1024 / 1024).toFixed(2);

    const infoText = `📊 *INFORMATIONS Th3-H4ck-b0T*\n\n` +
      `• *Nom du Bot:* ${config.botName}\n` +
      `• *Version Node:* ${process.version}\n` +
      `• *Plateforme:* ${process.platform} (${process.arch})\n` +
      `• *Utilisation Mémoire RAM:* ${ramUsed} MB\n` +
      `• *Bibliothèque WhatsApp:* @whiskeysockets/baileys v6\n\n` +
      `🔒 _Système sécurisé et opérationnel._`;

    await sock.sendMessage(remoteJid, { text: infoText }, { quoted: msg });
  }
};
