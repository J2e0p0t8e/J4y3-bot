export default {
  name: "ping",
  description: "Vérifie si le bot est en ligne et mesure le temps de réponse",
  category: "Général",
  async execute({ sock, msg, remoteJid, startTime }) {
    const latency = Date.now() - startTime;
    const uptimeSeconds = process.uptime();
    const hours = Math.floor(uptimeSeconds / 3600);
    const minutes = Math.floor((uptimeSeconds % 3600) / 60);
    const seconds = Math.floor(uptimeSeconds % 60);

    const responseText = `🏓 *PONG !*\n\n` +
      `⚡ *Latence:* ${latency} ms\n` +
      `⏱️ *Uptime:* ${hours}h ${minutes}m ${seconds}s\n` +
      `🤖 *Statut:* Th3-H4ck-b0T Actif 🚀`;

    await sock.sendMessage(remoteJid, { text: responseText }, { quoted: msg });
  }
};
