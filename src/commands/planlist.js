import scheduler from "../services/scheduler.js";

export default {
  name: 'planlist',
  description: 'Affiche la liste de tous les messages et statuts en attente de publication.',
  usage: '!planlist',
  category: "Planification",
  ownerOnly: true,
  async execute({ sock, msg }) {
    const remoteJid = msg.key.remoteJid;
    const tasks = scheduler.listTasks();
    
    if (tasks.length === 0) {
        return await sock.sendMessage(remoteJid, { text: `📭 Aucune tâche programmée.` }, { quoted: msg });
    }
    
    const rows = tasks.map(t => {
        const typeLbl = t.type === 'status' ? '📢 Statut' : `💬 → ${t.target || '?'}`;
        return `#${t.id} • ${t.label} • ${typeLbl}`;
    }).join('\n');
    
    await sock.sendMessage(remoteJid, { text: `⏰ *Tâches programmées* (${tasks.length})\n\n${rows}\n\nPour annuler : !plancancel <id>` }, { quoted: msg });
  }
};
