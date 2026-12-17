import { config } from '../config.js';
import { saveAiConfig } from '../services/aiConfigService.js';

export default {
  name: "blacklist",
  category: "Chatbot IA",
  description: 'Gère la liste noire de l\'IA',
  usage: '!blacklist <add|remove|list> <numéro>',
  adminOnly: false,
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const action = args[0]?.toLowerCase();
    const num = args[1]?.replace(/[^\d]/g, '');

    if (!config.aiBlockedNumbers) config.aiBlockedNumbers = [];
    const list = config.aiBlockedNumbers;

    if (action === 'add' && num) {
        if (!list.includes(num)) { list.push(num); saveAiConfig(); }
        await sock.sendMessage(remoteJid, { text: `✅ +${num} ajouté à la blacklist IA.\nActuelle : ${list.length ? list.map(n => '+' + n).join(', ') : '(vide)'}` }, { quoted: msg });
    } else if (action === 'remove' && num) {
        const idx = list.indexOf(num);
        if (idx >= 0) { list.splice(idx, 1); saveAiConfig(); }
        await sock.sendMessage(remoteJid, { text: `🗑️ +${num} retiré de la blacklist IA.\nActuelle : ${list.length ? list.map(n => '+' + n).join(', ') : '(vide)'}` }, { quoted: msg });
    } else if (action === 'list') {
        await sock.sendMessage(remoteJid, { text: `🤖 *Blacklist IA* (${list.length})\n${list.length ? list.map(n => '• +' + n).join('\n') : '_(vide)_'}\n\n_Les contacts listés ne reçoivent jamais de réponse IA._` }, { quoted: msg });
    } else {
        await sock.sendMessage(remoteJid, { text: `❌ Usage : !blacklist <add|remove|list> <numéro>` }, { quoted: msg });
    }
  }
};
