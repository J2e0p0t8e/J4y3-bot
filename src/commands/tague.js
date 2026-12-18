import { log } from '../utils/logger.js';

// -----------------------------------------------------------------------------
// !tague — mentionne une personne N fois (spam-tag).
//
// Usage :
//   !tague 5 @personne            -> tague 5 fois
//   !tague 5 fois @personne       -> idem ("fois" est ignoré)
//   !tague 5 @personne reveille-toi  -> message personnalisé
//   (en réponse à un message)  !tague 5  -> tague l'auteur du message cité
//
// Garde-fous : nombre borné (MAX_TAGS) + petit délai entre les messages pour
// éviter un bannissement WhatsApp pour flood.
// -----------------------------------------------------------------------------

const MAX_TAGS = 50;
const DELAY_MS = 600;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  name: 'tague',
  description: "Mentionne une personne plusieurs fois.",
  usage: '!tague <n> [fois] @personne [message]',
  category: 'Administration',
  adminOnly: true,
  async execute({ sock, msg, remoteJid, args }) {
    try {
      // 1) Nombre de répétitions : premier entier trouvé dans les arguments.
      let count = null;
      const rest = [];
      for (const a of args) {
        if (count === null && /^\d+$/.test(a)) {
          count = parseInt(a, 10);
          continue;
        }
        if (/^fois$/i.test(a)) continue; // mot de liaison ignoré
        rest.push(a);
      }

      if (count === null || count < 1) {
        return await sock.sendMessage(
          remoteJid,
          { text: '🚫 Indique un nombre.\nExemple : *!tague 5 fois @personne*' },
          { quoted: msg }
        );
      }

      if (count > MAX_TAGS) count = MAX_TAGS;

      // 2) Cible : mention, sinon l'auteur du message cité.
      const contextInfo =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo;

      const target =
        contextInfo?.mentionedJid?.[0] || contextInfo?.participant || null;

      if (!target) {
        return await sock.sendMessage(
          remoteJid,
          { text: '🚫 Mentionne la personne (@) ou réponds à son message.\nExemple : *!tague 5 fois @personne*' },
          { quoted: msg }
        );
      }

      // 3) Message : le texte restant (sans la mention) ou un défaut.
      const customText = rest
        .filter((w) => !w.startsWith('@'))
        .join(' ')
        .trim();

      const num = target.split('@')[0];

      log.info(`[TAGUE] ${count}x -> ${num} dans ${remoteJid}`);

      for (let i = 1; i <= count; i++) {
        const line = customText
          ? `@${num} ${customText}`
          : `@${num} (${i}/${count})`;
        await sock.sendMessage(remoteJid, { text: line, mentions: [target] });
        if (i < count) await sleep(DELAY_MS);
      }
    } catch (err) {
      log.error(`[TAGUE] Erreur: ${err.message}`);
      await sock.sendMessage(
        remoteJid,
        { text: '❌ Une erreur est survenue lors du tag.' },
        { quoted: msg }
      );
    }
  },
};
