import { config, getOwnerJid } from "../config.js";
import { log } from "../utils/logger.js";
import { isOwner } from "../services/authService.js";
import { globalCache } from "../utils/cache.js";
import { findViewOnce, mediaKeyOf, downloadViewOnce, sendMediaBuffer } from "../utils/viewonce.js";
import { uploadBinary, isConfigured } from "../services/cloudinary.js";
import { recallMessage } from "../utils/messageStore.js";

// Vrai si la Vue Unique détectée porte une mediaKey exploitable.
function aUneCle(hit) {
  const mk = hit?.mediaParent?.[hit?.mediaType]?.mediaKey;
  return !!(mk && mk.length);
}

export default {
  name: "vv",
  aliases: ["vv2", "vueunique", "viewonce"],
  description: "Révèle une Vue Unique citée (!vv dans le chat, !vv2 en privé). !vv on/off pour l'interception auto.",
  category: "Utilitaires & Sécurité",
  allowMembers: true, // Révéler une VU citée est ouvert ; les toggles restent owner-only.
  async execute({ sock, msg, remoteJid, args, body, sender }) {
    const arg = args[0]?.toLowerCase();
    const isSenderOwner = isOwner(sock, sender, msg);

    // --- Activation / désactivation de la capture automatique (owner only) ---
    if (arg === "on" || arg === "activer" || arg === "off" || arg === "desactiver") {
      if (!isSenderOwner) {
        return await sock.sendMessage(remoteJid, { text: "🚫 Seul le propriétaire peut modifier l'interception automatique." }, { quoted: msg });
      }
      config.captureAllVV = arg === "on" || arg === "activer";
      return await sock.sendMessage(remoteJid, {
        text: config.captureAllVV
          ? "👁️ *Interception Vue Unique : ACTIVÉE ✅*\nToute Vue Unique reçue est transmise automatiquement au DM du propriétaire."
          : "👁️ *Interception Vue Unique : DÉSACTIVÉE ❌*",
      }, { quoted: msg });
    }

    // --- Décodage manuel d'un message cité ---
    const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
    const quoted = contextInfo?.quotedMessage;

    if (!quoted) {
      return await sock.sendMessage(remoteJid, {
        text:
          `👁️ *VUE UNIQUE (ANTI-VIEW-ONCE)*\n\n` +
          `• *Révéler ici :* répondez à une Vue Unique avec \`${config.prefix}vv\`\n` +
          `• *Révéler en privé :* \`${config.prefix}vv2\`\n` +
          `• *Interception auto :* \`${config.prefix}vv on\` / \`${config.prefix}vv off\` (owner)`,
      }, { quoted: msg });
    }

    let hit = findViewOnce(quoted);

    // Le message CITÉ est souvent tronqué par WhatsApp (pas de mediaKey) →
    // "Cannot derive from empty media key". On récupère alors le message
    // ORIGINAL complet depuis le cache du bot (via son stanzaId), qui lui
    // contient la vraie mediaKey.
    const stanzaId = contextInfo?.stanzaId;
    if (!aUneCle(hit) && stanzaId) {
      const original = recallMessage({ id: stanzaId });
      const hitOriginal = original ? findViewOnce(original) : null;
      if (aUneCle(hitOriginal)) hit = hitOriginal;
    }

    if (!hit) {
      return await sock.sendMessage(remoteJid, { text: "❌ Le message cité n'est pas une Vue Unique valide." }, { quoted: msg });
    }

    if (!aUneCle(hit)) {
      return await sock.sendMessage(remoteJid, {
        text: "❌ Clé média introuvable pour cette Vue Unique. Le bot a peut-être redémarré après réception — renvoie la Vue Unique puis réessaie `" + config.prefix + "vv`.",
      }, { quoted: msg });
    }

    // Déduplication par mediaKey (robuste multi-appareils LID/PN).
    const dedupKey = mediaKeyOf(hit.mediaParent, hit.mediaType);
    if (dedupKey) {
      if (globalCache.has(dedupKey)) return;
      globalCache.add(dedupKey);
    }

    const isVv2 = body.toLowerCase().includes("vv2");
    if (isVv2 && !isSenderOwner) {
      return await sock.sendMessage(remoteJid, { text: "🚫 Le renvoi privé (!vv2) est réservé au propriétaire." }, { quoted: msg });
    }

    const fakeMsg = {
      key: {
        remoteJid,
        id: contextInfo.stanzaId,
        participant: contextInfo.participant || null,
      },
      message: hit.mediaParent,
    };

    try {
      await sock.sendMessage(remoteJid, { react: { text: "⏳", key: msg.key } });

      const buffer = await downloadViewOnce(sock, fakeMsg, hit.mediaParent);

      const originalCaption = hit.mediaParent[hit.mediaType]?.caption
        ? String(hit.mediaParent[hit.mediaType].caption)
        : "";
      const caption = originalCaption
        ? `👁️ *VUE UNIQUE DÉCODÉE*\n\n📝 *Légende :* ${originalCaption}`
        : "👁️ *VUE UNIQUE DÉCODÉE*";

      let linkDest = remoteJid;
      if (isVv2) {
        // Renvoi discret dans le DM du propriétaire.
        const ownerJid = getOwnerJid();
        if (!ownerJid) throw new Error("Numéro propriétaire non configuré.");
        linkDest = ownerJid;
        await sendMediaBuffer((jid, payload) => sock.sendMessage(jid, payload), ownerJid, hit.mediaType, buffer, caption);
      } else {
        // Révélation directe dans la discussion courante.
        await sendMediaBuffer(
          (jid, payload, opts) => sock.sendMessage(jid, payload, opts),
          remoteJid,
          hit.mediaType,
          buffer,
          caption,
          { quoted: msg }
        );
      }

      await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } });

      // Archivage Cloudinary (non-bloquant) : lien permanent de la Vue Unique.
      if (isConfigured() && Buffer.isBuffer(buffer)) {
        try {
          const up = await uploadBinary(buffer, `vv-${Date.now()}`, "viewonce");
          if (up.ok && up.url) {
            await sock.sendMessage(linkDest, { text: `🗄️ *Lien permanent (Cloudinary):*\n${up.url}` });
          }
        } catch (e) { log.warn?.(`[VV] Archivage Cloudinary ignoré: ${e.message}`); }
      }
      log.success(`[VV] Vue unique décodée (${isVv2 ? "DM owner" : "chat courant"}).`);
    } catch (e) {
      log.error("[VV] Erreur téléchargement:", e.message || e);
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      await sock.sendMessage(remoteJid, { text: `❌ Impossible de télécharger la Vue Unique (${e.message || "erreur de clé"}).` }, { quoted: msg });
    }
  },
};
