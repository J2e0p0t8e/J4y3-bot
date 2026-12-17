import { config } from "../config.js";
import { isGroupOpened } from "../services/groupMode.js";

// --- Harmonisation centralisée de l'affichage du menu ----------------------
// Regroupe les variantes de libellés de catégories sous un nom unique, pour
// éviter qu'une même famille soit éclatée en plusieurs blocs.
const CATEGORY_ALIASES = {
  "Téléchargement": "Téléchargements",
  "Utilitaires": "Utilitaires & Sécurité",
};

// Ordre d'affichage + emoji de chaque catégorie. Toute catégorie absente de
// cette liste est affichée à la fin (ordre alphabétique) avec une puce neutre.
const CATEGORY_ORDER = [
  ["Général", "📊"],
  ["Système", "ℹ️"],
  ["Téléchargements", "📥"],
  ["Utilitaires & Sécurité", "🛡️"],
  ["Chatbot IA", "🤖"],
  ["Administration Groupe", "👥"],
  ["Administration", "📣"],
  ["Planification", "🗓️"],
  ["Sécurité & Accès", "🔐"],
  ["Configuration", "⚙️"],
];

const canonical = (cat) => CATEGORY_ALIASES[cat] || cat || "Divers";

export default {
  name: "menu",
  aliases: ["help", "aide"],
  description: "Affiche le menu interactif et la liste des commandes disponibles",
  category: "Général",
  allowMembers: true,
  async execute({ sock, msg, remoteJid, commands }) {
    const isGroup = remoteJid.endsWith("@g.us");
    const groupStatus = isGroup
      ? (isGroupOpened(remoteJid) ? "🔓 *Open-Group (ACTIF)*" : "🔒 *Open-Group (INACTIF)*")
      : "💬 *Message Privé*";

    // Regroupe les commandes par catégorie canonique (sans les alias doublons).
    const categories = {};
    let total = 0;
    for (const [name, cmd] of commands.entries()) {
      if (cmd.name !== name) continue; // Ignore les alias dans l'affichage
      const cat = canonical(cmd.category);
      (categories[cat] ||= []).push(cmd);
      total++;
    }

    // Trie chaque bloc par nom de commande (lisibilité).
    for (const list of Object.values(categories)) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    // Construit l'ordre final : d'abord les catégories connues (dans l'ordre
    // défini), puis les éventuelles catégories restantes en alphabétique.
    const emojiByCat = new Map(CATEGORY_ORDER);
    const ordered = CATEGORY_ORDER.map(([c]) => c).filter((c) => categories[c]);
    const extra = Object.keys(categories)
      .filter((c) => !emojiByCat.has(c))
      .sort((a, b) => a.localeCompare(b));
    const finalOrder = [...ordered, ...extra];

    let menuText = `╭━━━〔 🤖 *${config.botName.toUpperCase()}* 〕━━━╮\n`;
    menuText += `┃ *Préfixe :* \`${config.prefix}\`\n`;
    menuText += `┃ *Statut :* ${groupStatus}\n`;
    menuText += `┃ *Créateur :* ${config.ownerName}\n`;
    menuText += `┃ *Commandes :* ${total}\n`;
    menuText += `╰━━━━━━━━━━━━━━━━━━╯\n\n`;

    for (const catName of finalOrder) {
      const emoji = emojiByCat.get(catName) || "📂";
      menuText += `${emoji} *${catName.toUpperCase()}*\n`;
      for (const cmd of categories[catName]) {
        const badge = cmd.requiresGroupOpen ? " 🔓 _(requiert !open-group)_" : "";
        menuText += `  • \`${config.prefix}${cmd.name}\` — ${cmd.description}${badge}\n`;
      }
      menuText += `\n`;
    }

    menuText += `💡 _Tape \`${config.prefix}<commande>\` pour l'utiliser._`;

    await sock.sendMessage(remoteJid, { text: menuText }, { quoted: msg });
  }
};
