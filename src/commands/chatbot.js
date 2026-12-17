import { config } from '../config.js';
import { log } from '../utils/logger.js';
import { saveAiConfig } from '../services/aiConfigService.js';

export default {
  name: "chatbot",
  category: "Chatbot IA",
  description: 'Active/désactive la réponse IA automatique dans les messages privés.',
  usage: '!chatbot <on|off>',
  adminOnly: false,
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const arg = args[0]?.toLowerCase();

    if (arg === 'on') {
        config.aiAutoReply = true;
        saveAiConfig();
        await sock.sendMessage(remoteJid, { text: `🤖 *Chatbot IA : ACTIVÉ*\n\nLes messages privés non-commandes recevront une réponse automatique (mimique de ta personnalité, via ${config.aiProvider}).` }, { quoted: msg });
    } else if (arg === 'off') {
        config.aiAutoReply = false;
        saveAiConfig();
        await sock.sendMessage(remoteJid, { text: `🤖 *Chatbot IA : DÉSACTIVÉ*` }, { quoted: msg });
    } else {
        await sock.sendMessage(remoteJid, { text: `❌ Usage : !chatbot on ou !chatbot off` }, { quoted: msg });
    }
  }
};
