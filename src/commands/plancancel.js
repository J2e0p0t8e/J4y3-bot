import scheduler from "../services/scheduler.js";

export default {
  name: 'plancancel',
  description: 'Annule une tâche programmée.',
  usage: '!plancancel <ID>',
  category: "Planification",
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const idArg = args[0];
    
    if (!idArg) {
        return await sock.sendMessage(remoteJid, { text: `❌ Spécifie l'id (ex: !plancancel 3). Liste avec !planlist.` }, { quoted: msg });
    }
    
    const removed = scheduler.cancelTask(idArg);
    if (!removed) {
        return await sock.sendMessage(remoteJid, { text: `❌ Tâche #${idArg} introuvable.` }, { quoted: msg });
    }
    
    await sock.sendMessage(remoteJid, { text: `🗑️ Tâche #${removed.id} (${removed.type} - ${removed.label}) annulée.` }, { quoted: msg });
  }
};
