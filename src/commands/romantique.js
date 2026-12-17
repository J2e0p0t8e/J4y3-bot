import { config } from '../config.js';
import { saveAiConfig } from '../services/aiConfigService.js';

export default {
  name: "romantique",
  category: "Chatbot IA",
  description: 'Gère la liste des copines (mode romantique) de l\'IA',
  usage: '!romantique <add|remove|list> <numéro>',
  adminOnly: false,
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const action = args[0]?.toLowerCase();
    const num = args[1]?.replace(/[^\d]/g, '');

    if (!config.aiRomanticNumbers) config.aiRomanticNumbers = [];
    const list = config.aiRomanticNumbers;

    if (action === 'add' && num) {
        if (!list.includes(num)) { list.push(num); saveAiConfig(); }
        await sock.sendMessage(remoteJid, { text: `✅ +${num} ajouté au mode Romantique.\nActuelle : ${list.length ? list.map(n => '+' + n).join(', ') : '(vide)'}` }, { quoted: msg });
    } else if (action === 'remove' && num) {
        const idx = list.indexOf(num);
        if (idx >= 0) { list.splice(idx, 1); saveAiConfig(); }
        await sock.sendMessage(remoteJid, { text: `🗑️ +${num} retiré du mode Romantique.\nActuelle : ${list.length ? list.map(n => '+' + n).join(', ') : '(vide)'}` }, { quoted: msg });
    } else if (action === 'list') {
        await sock.sendMessage(remoteJid, { text: `🤖 *Mode Romantique* (${list.length})\n${list.length ? list.map(n => '• +' + n).join('\n') : '_(vide)_'}\n\n_Ces contacts déclencheront la personnalité romantique._` }, { quoted: msg });
    } else {
        await sock.sendMessage(remoteJid, { text: `❌ Usage : !romantique <add|remove|list> <numéro>` }, { quoted: msg });
    }
  }
};
