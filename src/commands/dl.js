import fs from "node:fs";
import { log } from "../utils/logger.js";
import { sendWithHumanDelay } from "../utils/stealth.js";
import { telecharger, resolveFormat } from "../utils/mediapulse.js";
import { uploadBinary, isConfigured } from "../services/cloudinary.js";

// Taille max envoyable sur WhatsApp (Mo). Au-delà, on bascule sur Cloudinary.
const MAX_MB = Number(process.env.DL_MAX_MB || 100);
// Plafond pour tenter l'upload Cloudinary (au-delà, on ne charge pas en RAM).
const CLOUD_MAX_MB = Number(process.env.DL_CLOUD_MAX_MB || 200);

export default {
  name: "dl",
  aliases: ["download", "telecharger", "dltel"],
  description:
    "Télécharge une vidéo (mp4) ou l'audio (mp3) depuis un lien et l'envoie ici. " +
    "Usage : !dl <lien> [audio|720p|1080p|best|480p]",
  category: "Téléchargement",
  async execute({ sock, msg, remoteJid, args }) {
    const url = (args[0] || "").trim();

    if (!url || !/^https?:\/\//i.test(url)) {
      return await sock.sendMessage(remoteJid, {
        text:
          "📥 *Téléchargeur*\n\n" +
          "Usage : *!dl <lien> [format]*\n\n" +
          "• `!dl https://youtu.be/xxxx` → vidéo (720p)\n" +
          "• `!dl https://youtu.be/xxxx audio` → musique MP3\n" +
          "• `!dl <lien> 1080p` / `best` / `480p` → autres qualités\n\n" +
          "_Sites : YouTube, TikTok (sans filigrane), Instagram, Facebook, X, Reddit…_",
      }, { quoted: msg });
    }

    const { fmt, kind } = resolveFormat(args[1]);

    await sock.sendMessage(remoteJid, { react: { text: "⏳", key: msg.key } });

    let res;
    try {
      res = await telecharger(url, fmt);
    } catch (e) {
      log.error("[DL] Échec téléchargement:", e.message);
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      return await sock.sendMessage(remoteJid, {
        text: `❌ Échec du téléchargement : ${e.message}`,
      }, { quoted: msg });
    }

    const sizeMb = (res.taille_octets || 0) / (1024 * 1024);
    if (sizeMb > MAX_MB) {
      // Trop lourd pour WhatsApp → on tente Cloudinary et on envoie le lien.
      if (isConfigured() && sizeMb <= CLOUD_MAX_MB) {
        try {
          await sock.sendMessage(remoteJid, { react: { text: "☁️", key: msg.key } });
          const buf = fs.readFileSync(res.chemin_fichier);
          const up = await uploadBinary(buf, res.nom_fichier || `dl-${Date.now()}`, "dl");
          if (up.ok && up.url) {
            await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } });
            return await sock.sendMessage(remoteJid, {
              text:
                `📦 *${res.titre || res.nom_fichier}*\n` +
                `Trop lourd pour WhatsApp (${res.taille_texte || Math.round(sizeMb) + " Mo"}), envoyé sur le cloud :\n\n` +
                `🔗 ${up.url}`,
            }, { quoted: msg });
          }
        } catch (e) {
          log.warn?.(`[DL] Bascule Cloudinary échouée: ${e.message}`);
        } finally {
          try { fs.unlinkSync(res.chemin_fichier); } catch { /* ignore */ }
        }
      } else {
        try { fs.unlinkSync(res.chemin_fichier); } catch { /* ignore */ }
      }
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      return await sock.sendMessage(remoteJid, {
        text:
          `❌ Fichier trop lourd pour WhatsApp (${res.taille_texte || Math.round(sizeMb) + " Mo"}, max ${MAX_MB} Mo).\n` +
          `Essaie plus léger : *!dl <lien> 480p* ou *!dl <lien> audio*.`,
      }, { quoted: msg });
    }

    try {
      const caption = `✅ *${res.titre || res.nom_fichier}*${res.taille_texte ? `\n📦 ${res.taille_texte}` : ""}`;

      if (kind === "audio") {
        // Baileys lit directement le fichier depuis le disque ({ url }) → pas de
        // chargement intégral en RAM (important sur petit serveur / téléphone).
        await sendWithHumanDelay(sock, remoteJid, {
          audio: { url: res.chemin_fichier },
          mimetype: "audio/mpeg",
        });
        await sendWithHumanDelay(sock, remoteJid, { text: caption });
      } else {
        await sendWithHumanDelay(sock, remoteJid, {
          video: { url: res.chemin_fichier },
          caption,
        });
      }

      await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } });
      log.success(`[DL] Envoyé : ${res.nom_fichier} (${res.taille_texte})`);
    } catch (e) {
      log.error("[DL] Envoi WhatsApp échoué:", e.message);
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      await sock.sendMessage(remoteJid, {
        text: `❌ Téléchargement OK mais l'envoi WhatsApp a échoué : ${e.message}`,
      }, { quoted: msg });
    } finally {
      // Nettoyage disque systématique : on ne garde pas les fichiers sur le serveur.
      try { fs.unlinkSync(res.chemin_fichier); } catch { /* ignore */ }
    }
  },
};
