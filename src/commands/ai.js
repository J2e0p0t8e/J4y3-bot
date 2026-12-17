import { config } from '../config.js';
import { log } from '../utils/logger.js';
import AIService from '../services/aiService.js';

let aiService = null;

export default {
  name: 'ai',
  description: 'Pose une question ponctuelle directe à l\'IA.',
  usage: '!ai <question>',
  category: "Chatbot IA",
  allowMembers: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const question = args.join(' ');

    if (!question) {
        return await sock.sendMessage(remoteJid, { text: `❌ Usage : !ai <question>` }, { quoted: msg });
    }

    if (!aiService) {
        aiService = new AIService(config);
    }

    try {
        await sock.sendMessage(remoteJid, { react: { text: "🤖", key: msg.key } });
        const reply = await aiService.generateReply(remoteJid, question, { mode: 'default' });
        await sock.sendMessage(remoteJid, { text: reply }, { quoted: msg });
    } catch (err) {
        log.error(`[AI COMMAND] Erreur: ${err.message}`);
        await sock.sendMessage(remoteJid, { text: `❌ Erreur IA : ${err.message}` }, { quoted: msg });
    }
  }
};
