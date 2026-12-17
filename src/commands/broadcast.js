import { log } from '../utils/logger.js';
import { getAuthorizedUsers } from '../services/authService.js';
import { sendWithHumanDelay } from '../utils/stealth.js';

export default {
  name: 'broadcast',
  description: 'Diffuse un message à tous les utilisateurs autorisés en DM.',
  usage: '!broadcast <message>',
  category: "Administration",
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const message = args.join(' ');

    if (!message) {
      return await sock.sendMessage(remoteJid, { text: `❌ Usage : !broadcast <message>` }, { quoted: msg });
    }

    // Baileys v6 n'expose pas de store de chats : on diffuse vers la liste des
    // utilisateurs explicitement autorisés (source fiable et maîtrisée).
    const targets = getAuthorizedUsers().map((n) => `${n}@s.whatsapp.net`);
    if (targets.length === 0) {
      return await sock.sendMessage(remoteJid, { text: `ℹ️ Aucun utilisateur autorisé à qui diffuser. Ajoutez-en avec \`!authorize\`.` }, { quoted: msg });
    }

    await sock.sendMessage(remoteJid, { react: { text: "📢", key: msg.key } });

    let count = 0;
    for (const jid of targets) {
      try {
        // sendWithHumanDelay espace les envois (file anti-ban).
        await sendWithHumanDelay(sock, jid, { text: `📢 *BROADCAST*\n\n${message}` });
        count++;
      } catch (e) {
        log.warn(`[BROADCAST] Échec vers ${jid}: ${e.message}`);
      }
    }

    await sock.sendMessage(remoteJid, { text: `✅ Message diffusé à ${count}/${targets.length} utilisateur(s) autorisé(s).` }, { quoted: msg });
  }
};
