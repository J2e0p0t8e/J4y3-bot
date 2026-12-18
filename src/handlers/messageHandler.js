import { config, getOwnerJid } from "../config.js";
import { log } from "../utils/logger.js";
import { checkAndProcessAntiSpam } from "../services/antiSpam.js";
import { isGroupOpened } from "../services/groupMode.js";
import { isUserAuthorized, isOwner } from "../services/authService.js";
import { getGroupMetadata, isGroupAdmin } from "../utils/group.js";
import { globalCache } from "../utils/cache.js";
import { findViewOnce, mediaKeyOf, downloadViewOnce, sendMediaBuffer } from "../utils/viewonce.js";
import { storeViewOnce } from "../utils/viewOnceStore.js";
import { sendWithHumanDelay } from "../utils/stealth.js";
import AIService from "../services/aiService.js";
import { botReady } from "../connection.js";

let aiServiceInstance = null;

/** Résout le numéro de téléphone lisible d'un expéditeur (gère le LID). */
async function resolveSenderNumber(sock, senderJid, msg) {
  let pn = msg.key?.participantPn;
  if (!pn && senderJid?.endsWith("@lid")) {
    try {
      pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(senderJid);
    } catch { /* ignore */ }
  }
  return (pn || senderJid || "").split("@")[0].split(":")[0];
}

/** Capture automatique d'une Vue Unique reçue → transfert au DM du propriétaire. */
async function handleViewOnceCapture(sock, msg, remoteJid, participantJid) {
  const hit = findViewOnce(msg.message || {});
  if (!hit) return;

  // Déduplication multi-appareils. Clé primaire = mediaKey (stable quel que
  // soit l'appareil). Secours = stanzaId du message, pour les cas où le
  // mediaKey est absent (sinon la même VU serait transmise 2 fois en DM).
  const dedupKey = mediaKeyOf(hit.mediaParent, hit.mediaType) || (msg.key?.id ? `vo:${msg.key.id}` : null);
  if (dedupKey) {
    if (globalCache.has(dedupKey)) return;
    globalCache.add(dedupKey);
  }

  const ownerJid = getOwnerJid();
  if (!ownerJid) {
    log.warn("[VIEW-ONCE] Aucun numéro propriétaire configuré — capture ignorée.");
    return;
  }

  try {
    const senderJid = participantJid || remoteJid;
    const senderNumber = await resolveSenderNumber(sock, senderJid, msg);
    const isGroupChat = remoteJid.endsWith("@g.us");

    log.info(`[VIEW-ONCE] 👁️ Vue unique reçue de +${senderNumber} (${isGroupChat ? "Groupe" : "Privé"}) — transfert DM.`);

    const buffer = await downloadViewOnce(sock, msg, hit.mediaParent);

    // Mémorise le média déchiffré pour que `!vv` puisse le resservir plus tard
    // (même sur un message cité tronqué sans mediaKey).
    storeViewOnce({
      id: msg.key?.id,
      mediaKey: mediaKeyOf(hit.mediaParent, hit.mediaType),
      mediaType: hit.mediaType,
      buffer,
      caption: hit.mediaParent?.[hit.mediaType]?.caption ? String(hit.mediaParent[hit.mediaType].caption) : "",
    });

    let sourceLabel = "Discussion privée";
    if (isGroupChat) {
      const meta = await getGroupMetadata(sock, remoteJid);
      sourceLabel = `Groupe "${meta?.subject || remoteJid}"`;
    }

    const caption =
      `👁️ *VUE UNIQUE CAPTURÉE (AUTO)*\n` +
      `👤 *Expéditeur :* +${senderNumber}\n` +
      `📍 *Provenance :* ${sourceLabel}`;

    await sendMediaBuffer(
      (jid, payload, opts) => sendWithHumanDelay(sock, jid, payload, opts),
      ownerJid,
      hit.mediaType,
      buffer,
      caption
    );

    log.success(`[VIEW-ONCE] ✅ Vue unique (+${senderNumber}) transmise à l'Owner.`);
  } catch (err) {
    log.error("[VIEW-ONCE] Échec de la capture:", err.message || err);
  }
}

/** Réponse automatique du chatbot IA en DM. */
async function handleAiAutoReply(sock, msg, remoteJid, participantJid) {
  const num = (participantJid || remoteJid).split("@")[0].replace(/\D/g, "");
  if (config.aiBlockedNumbers.includes(num)) return;
  if (config.aiAllowedNumbers.length > 0 && !config.aiAllowedNumbers.includes(num)) return;

  const body = extractBody(msg.message);
  if (!body.trim()) return;

  try {
    if (!aiServiceInstance) aiServiceInstance = new AIService(config);
  } catch (err) {
    log.error(`[AI AUTO] Initialisation impossible: ${err.message}`);
    return;
  }

  const mode = config.aiRomanticNumbers.includes(num) ? "romantic" : "default";

  try {
    await sock.readMessages([msg.key]);
    await sock.presenceSubscribe(remoteJid);
    await sock.sendPresenceUpdate("composing", remoteJid);

    const reply = await aiServiceInstance.generateReply(remoteJid, body.trim(), { mode });
    const delay = Math.random() * (config.aiTypingDelayMsMax - config.aiTypingDelayMsMin) + config.aiTypingDelayMsMin;

    setTimeout(async () => {
      try {
        await sock.sendPresenceUpdate("paused", remoteJid);
        await sock.sendMessage(remoteJid, { text: reply }, { quoted: msg });
      } catch (err) {
        log.error(`[AI AUTO] Envoi réponse: ${err.message}`);
      }
    }, delay);
  } catch (err) {
    log.error(`[AI AUTO] Erreur: ${err.message}`);
  }
}

/** Extrait le corps texte d'un message selon son type. */
function extractBody(message) {
  return (
    message?.conversation ||
    message?.extendedTextMessage?.text ||
    message?.imageMessage?.caption ||
    message?.videoMessage?.caption ||
    ""
  );
}

/** Convertit un messageTimestamp Baileys (number | Long) en ms. */
function timestampToMs(ts) {
  if (!ts) return null;
  const seconds = typeof ts === "number" ? ts : (ts.toNumber ? ts.toNumber() : ts.low || Number(ts));
  return seconds * 1000;
}

export async function handleIncomingMessage({ sock, m, commandHandler }) {
  try {
    if (!m.messages || m.messages.length === 0) return;

    // 🛡️ Verrou de démarrage : ignorer tout tant que le bot n'est pas prêt.
    if (!botReady) return;
    // 🛡️ Ne traiter que les vrais nouveaux messages (pas l'historique rejoué).
    if (m.type !== "notify") return;

    for (const msg of m.messages) {
      await processMessage(sock, msg, commandHandler);
    }
  } catch (error) {
    log.error("Erreur dans messageHandler:", error);
  }
}

async function processMessage(sock, msg, commandHandler) {
  if (!msg.message) return;

  // 🛡️ Anti-replay : rejeter les messages trop anciens.
  const msgMs = timestampToMs(msg.messageTimestamp);
  if (msgMs && Date.now() - msgMs > config.maxMessageAgeMs) return;

  // 🛡️ Déduplication par stanzaId (LID + PN peuvent livrer 2 fois).
  const stanzaId = msg.key?.id;
  if (stanzaId) {
    if (globalCache.has(stanzaId)) return;
    globalCache.add(stanzaId);
  }

  const remoteJid = msg.key.remoteJid;
  if (!remoteJid || remoteJid === "status@broadcast") return;

  const participantJid = msg.key.participant;
  const sender = participantJid || remoteJid;
  const isGroup = remoteJid.endsWith("@g.us");

  // --- Capture automatique Vue Unique (uniquement les messages reçus) ---
  if (config.captureAllVV && !msg.key.fromMe) {
    await handleViewOnceCapture(sock, msg, remoteJid, participantJid);
  }

  // Ignorer ses propres messages si l'auto-réponse est désactivée.
  if (msg.key.fromMe && !config.allowSelfResponse) return;

  // Anti-spam groupe (compte tous les messages).
  if (await checkAndProcessAntiSpam({ sock, remoteJid, sender })) return;

  const trimmedBody = extractBody(msg.message).trim();
  const isPrefixed = trimmedBody.startsWith(config.prefix) || trimmedBody.startsWith("/");

  // --- Chatbot IA (DM uniquement, jamais ses propres messages) ---
  if (!isPrefixed) {
    if (config.aiAutoReply && !isGroup && !msg.key.fromMe) {
      await handleAiAutoReply(sock, msg, remoteJid, participantJid);
    }
    return;
  }

  await dispatchCommand({ sock, msg, commandHandler, remoteJid, sender, isGroup, trimmedBody });
}

async function dispatchCommand({ sock, msg, commandHandler, remoteJid, sender, isGroup, trimmedBody }) {
  const usedPrefix = trimmedBody.startsWith(config.prefix) ? config.prefix : "/";
  const args = trimmedBody.slice(usedPrefix.length).trim().split(/ +/);
  const commandName = args.shift().toLowerCase();

  const command = commandHandler.getCommand(commandName);
  if (!command) return;

  const isSenderOwner = isOwner(sock, sender, msg);

  // 🔒 Owner only
  if (command.ownerOnly && !isSenderOwner) {
    await sock.sendMessage(remoteJid, { text: "🚫 *Accès refusé :* Cette commande est strictement réservée au créateur du bot." }, { quoted: msg });
    log.warn(`Commande '${commandName}' refusée (ownerOnly) pour ${sender}`);
    return;
  }

  // 🔒 Contrôle d'accès DM
  if (!isGroup) {
    if (!isUserAuthorized(sock, sender, msg)) {
      log.warn(`Commande '${commandName}' ignorée en DM (non autorisé: ${sender.split("@")[0]})`);
      return; // silence radio
    }
  }

  // 🔒 Contrôle d'accès groupe
  if (isGroup) {
    const meta = await getGroupMetadata(sock, remoteJid);
    const isAdmin = isSenderOwner || (meta && isGroupAdmin(meta, sender));

    if (command.requiresGroupOpen && !isGroupOpened(remoteJid) && !isSenderOwner) {
      await sock.sendMessage(remoteJid, {
        text: `⚠️ *Commande inactive :* \`${config.prefix}${command.name}\` nécessite d'activer le mode via \`${config.prefix}open-group\`.`,
      }, { quoted: msg });
      return;
    }

    // Règle : en groupe, une commande exige le statut admin, SAUF si elle est
    // explicitement ouverte aux membres (`allowMembers`) ou débloquée par le
    // mode open-group (hors commandes strictement `adminOnly`).
    const openGroupBypass =
      command.requiresGroupOpen && isGroupOpened(remoteJid) && command.adminOnly !== true;
    const isMemberAllowed = command.allowMembers === true || openGroupBypass;

    if (!isAdmin && !isMemberAllowed) {
      await sock.sendMessage(remoteJid, { text: "🚫 *Accès restreint :* Seuls les administrateurs peuvent utiliser cette commande." }, { quoted: msg });
      log.warn(`Commande '${commandName}' refusée (non-admin: ${sender}) dans ${remoteJid}`);
      return;
    }
  }

  log.cmd(sender, `${usedPrefix}${commandName}`);

  try {
    await command.execute({
      sock,
      msg,
      remoteJid,
      args,
      sender,
      body: trimmedBody,
      commandHandler,
      commands: commandHandler.commands,
      startTime: Date.now(),
    });
  } catch (err) {
    log.error(`Erreur lors de l'exécution de '${commandName}':`, err.message || err);
    try {
      await sock.sendMessage(remoteJid, { text: `❌ Une erreur est survenue lors de l'exécution de \`${commandName}\`.` }, { quoted: msg });
    } catch { /* ignore */ }
  }
}
