import scheduler from "../services/scheduler.js";

export default {
  name: 'planreset',
  description: 'Supprime toutes les programmations en cours.',
  usage: '!planreset',
  category: "Planification",
  ownerOnly: true,
  async execute({ sock, msg }) {
    const remoteJid = msg.key.remoteJid;
    const count = scheduler.clearTasks();
    await sock.sendMessage(remoteJid, { text: `🧹 ${count} tâche(s) supprimée(s).` }, { quoted: msg });
  }
};
