import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { config, getOwnerJid } from "../config.js";
import { log, logger } from "../utils/logger.js";
import { sendWithHumanDelay } from "../utils/stealth.js";
import { getGroupMetadata } from "../utils/group.js";
import { globalCache } from "../utils/cache.js";
import { uploadBinary, isConfigured } from "./cloudinary.js";

let messageCache = new Map();
const CACHE_LIMIT = config.antiDeleteCacheLimit || 500;
let focusAntiDeleteJids = new Set();
let onRecoveredCallback = null;
let onLogCallback = null;

// Historique des messages supprimés récents par salon pour la commande !deleted
const deletedHistory = new Map();
const MAX_DELETED_HISTORY = 20;

/**
 * Définit le callback pour les statistiques.
 */
export const setOnRecovered = (cb) => {
    onRecoveredCallback = cb;
};

/**
 * Définit le callback de journalisation.
 */
export const setOnLog = (cb) => {
    onLogCallback = cb;
};

/**
 * Ajoute une cible au focus anti-suppression.
 */
export const addFocus = (jid) => {
    focusAntiDeleteJids.add(jid);
};

/**
 * Supprime une cible du focus.
 */
export const removeFocus = (jid) => {
    focusAntiDeleteJids.delete(jid);
};

/**
 * Vide la liste du focus.
 */
export const clearFocus = () => {
    focusAntiDeleteJids.clear();
};

/**
 * Récupère la liste actuelle du focus.
 */
export const getFocusList = () => Array.from(focusAntiDeleteJids);

/**
 * Fonction interne pour signaler une suppression de message ou statut.
 */
export const reportRevocation = async (sock, deletedId) => {
    if (!config.antiDeleteEnabled) {
        log.info(`[ANTIDELETE] Suppression ignorée (ID: ${deletedId}) car l'option est sur OFF.`);
        return;
    }

    // 🛡️ ANTI-DOUBLON : WhatsApp livre souvent la même révocation DEUX fois —
    // une fois via messages.upsert (protocolMessage) et une fois via
    // messages.update. L'envoi étant lent (délais anti-ban), les deux appels
    // passent le messageCache.get avant le delete final → double rapport.
    // On marque l'ID de façon SYNCHRONE (avant tout await) pour n'en traiter
    // qu'un seul. TTL du cache (60s) largement suffisant : les 2 events sont
    // quasi simultanés.
    if (!deletedId) return;
    const revokeKey = `revoked:${deletedId}`;
    if (globalCache.has(revokeKey)) {
        log.info(`[ANTIDELETE] Révocation ${deletedId} déjà traitée — doublon ignoré.`);
        return;
    }
    globalCache.add(revokeKey);

    const cached = messageCache.get(deletedId);
    if (cached) {
        // Toggle séparé : si le message provient d'un statut et que la récup
        // de statuts est désactivée (!antidelete statut off), on ignore.
        if (cached.chat === 'status@broadcast' && config.antiDeleteStatusEnabled === false) {
            log.info(`[ANTIDELETE] Statut supprimé ignoré (ID: ${deletedId}) car antiDeleteStatusEnabled=false.`);
            messageCache.delete(deletedId);
            return;
        }

        // Skip list par groupe : si le chat est un groupe listé dans
        // config.antiDeleteSkipGroups, on ignore la suppression.
        if (cached.chat.endsWith('@g.us')
                && Array.isArray(config.antiDeleteSkipGroups)
                && config.antiDeleteSkipGroups.includes(cached.chat)) {
            log.info(`[ANTIDELETE] Groupe skip-list (ID: ${deletedId}, chat: ${cached.chat}) — récup ignorée.`);
            messageCache.delete(deletedId);
            return;
        }

        // Si focusAntiDeleteJids n'est pas vide, on ne rapporte QUE si le message
        // vient d'une cible (contact ou chat/groupe).
        if (focusAntiDeleteJids.size > 0) {
            const senderNum = cached.from.split('@')[0].split(':')[0];
            const chatNum = cached.chat.split('@')[0].split(':')[0];
            const senderPnNum = cached.fromPn ? cached.fromPn.split('@')[0].split(':')[0] : null;

            const isTargeted = Array.from(focusAntiDeleteJids).some(jid =>
                cached.from.includes(jid)
                || cached.chat.includes(jid)
                || senderNum === jid
                || chatNum === jid
                || (senderPnNum && (senderPnNum === jid || cached.fromPn.includes(jid)))
            );

            if (!isTargeted) {
                log.info(`[ANTIDELETE] Suppression ignorée (ID: ${deletedId}) car focus actif et cible non correspondante.`);
                return;
            }
        }

        try {
            // On redirige vers le DM du propriétaire (source unique de vérité).
            const botJid = sock.user?.id ? (sock.user.id.split(':')[0] + '@s.whatsapp.net') : null;
            const ownerJid = getOwnerJid();
            const destination = config.antiDeleteChat || ownerJid || botJid || cached.chat;

            const senderRaw = (cached.fromPn || cached.from).split('@')[0].split(':')[0];
            const senderDisplay = cached.pushName ? `${cached.pushName} (+${senderRaw})` : `+${senderRaw}`;

            const isGroup = cached.chat.endsWith('@g.us');
            const isStatus = cached.chat === 'status@broadcast';

            let typeLabel, sourceLabel, typeIcon;
            if (isStatus) {
                typeIcon = '📸';
                typeLabel = 'Statut supprimé';
                sourceLabel = `Statut de ${senderDisplay}`;
            } else if (isGroup) {
                let groupName = cached.chat.split('@')[0];
                const meta = await getGroupMetadata(sock, cached.chat);
                if (meta?.subject) groupName = meta.subject;
                typeIcon = '👥';
                typeLabel = 'Message de groupe supprimé';
                sourceLabel = `Groupe "${groupName}"`;
            } else {
                typeIcon = '💬';
                typeLabel = 'Message privé supprimé';
                sourceLabel = `Chat privé avec ${senderDisplay}`;
            }

            const timestampVal = typeof cached.timestamp === 'object' && cached.timestamp.toNumber ? cached.timestamp.toNumber() : Number(cached.timestamp);
            const time = new Date(timestampVal * 1000).toLocaleString('fr-FR');

            const chatJid = cached.chat;
            const senderJidRaw = cached.from;
            const senderJidPn = cached.fromPn || '';
            const msgId = cached.id || deletedId;

            let blacklistHint;
            if (isGroup) {
                blacklistHint = `│ 🧱 *Blacklist groupe:* \`${chatJid}\``;
            } else {
                blacklistHint = `│ 🧱 *Blacklist expéditeur:* \`${senderRaw}\``;
            }

            // Archivage Cloudinary (non-bloquant) : lien permanent du média supprimé.
            let cloudLine = "";
            if (cached.media && Buffer.isBuffer(cached.media) && isConfigured()) {
                try {
                    const up = await uploadBinary(cached.media, `antidelete-${msgId}`, "antidelete");
                    if (up.ok && up.url) cloudLine = `│ 🗄️ *Lien permanent:* ${up.url}\n`;
                } catch (e) { log.warn?.(`[ANTIDELETE] Archivage Cloudinary ignoré: ${e.message}`); }
            }

            const report = `╭───〔 ❌ *${typeLabel.toUpperCase()}* 〕───⬣\n` +
                           `│ ${typeIcon} *Type:* ${typeLabel}\n` +
                           `│ 👤 *Auteur:* ${senderDisplay}\n` +
                           `│ 📍 *Source:* ${sourceLabel}\n` +
                           `│ ⏰ *Heure:* ${time}\n` +
                           `│ 💬 *Contenu:* ${cached.content || "(Pas de texte)"}\n` +
                           `│ \n` +
                           `│ 🆔 *Chat JID:* \`${chatJid}\`\n` +
                           `│ 🆔 *Expéditeur JID:* \`${senderJidRaw}\`${senderJidPn ? `\n│ 🆔 *Expéditeur PN:* \`${senderJidPn}\`` : ''}\n` +
                           `│ 🆔 *Message ID:* \`${msgId}\`\n` +
                           `${cloudLine}` +
                           `${blacklistHint}\n` +
                           `╰──────────────⬣`;

            // Enregistrer dans l'historique local pour !deleted
            let history = deletedHistory.get(cached.chat) || [];
            history.unshift({
                ...cached,
                deleteTimestamp: Date.now(),
                report,
                typeLabel,
                sourceLabel
            });
            if (history.length > MAX_DELETED_HISTORY) history.pop();
            deletedHistory.set(cached.chat, history);

            // Destinataires de notification
            const destinations = new Set();
            if (destination) destinations.add(destination);
            if (ownerJid) destinations.add(ownerJid);

            for (const targetDm of destinations) {
                if (cached.media) {
                    if (cached.type === 'imageMessage') {
                        await sendWithHumanDelay(sock, targetDm, { image: cached.media, caption: report });
                    } else if (cached.type === 'videoMessage') {
                        await sendWithHumanDelay(sock, targetDm, { video: cached.media, caption: report });
                    } else if (cached.type === 'audioMessage') {
                        await sendWithHumanDelay(sock, targetDm, { audio: cached.media, mimetype: 'audio/mp4', ptt: true });
                        await sendWithHumanDelay(sock, targetDm, { text: report });
                    } else if (cached.type === 'stickerMessage') {
                        await sendWithHumanDelay(sock, targetDm, { sticker: cached.media });
                        await sendWithHumanDelay(sock, targetDm, { text: report });
                    } else {
                        await sendWithHumanDelay(sock, targetDm, { text: report });
                    }
                } else {
                    await sendWithHumanDelay(sock, targetDm, { text: report });
                }
            }
            
            log.success(`[ANTIDELETE] Rapport envoyé pour ${deletedId} (${typeLabel})`);
            if (onRecoveredCallback) onRecoveredCallback(senderRaw);
            messageCache.delete(deletedId);
        } catch (e) {
            log.error("[ANTIDELETE] Send error:", e.message || e);
        }
    } else {
        log.info(`[ANTIDELETE] Message ${deletedId} supprimé mais absent du cache.`);
    }
};

/**
 * Stocke les messages entrants dans le cache anti-suppression.
 */
export const handleUpsert = async (sock, m) => {
    if (!m || !m.messages || m.messages.length === 0) return;
    // Baileys livre des LOTS : on doit tous les mettre en cache, pas seulement
    // le premier, sinon la suppression des autres serait irrécupérable.
    for (const msg of m.messages) {
        await cacheSingleMessage(sock, msg);
    }
};

const cacheSingleMessage = async (sock, msg) => {
    try {
        if (!msg || !msg.message) return;

        // Détection de suppression directe via ProtocolMessage dans UPSERT
        const protocolMsg = msg.message.protocolMessage;
        if (protocolMsg && (protocolMsg.type === 0 || protocolMsg.type === 3 || protocolMsg.type === "REVOKE")) {
            const deletedId = protocolMsg.key?.id;
            if (deletedId) {
                log.info(`[ANTIDELETE] Suppression détectée dans UPSERT (ID: ${deletedId})`);
                await reportRevocation(sock, deletedId);
                return;
            }
        }

        // On ignore les messages du bot lui-même pour ne pas saturer le cache
        if (msg.key.fromMe) return;

        const id = msg.key.id;
        const from = msg.key.remoteJid;
        const participant = msg.key.participant || from;
        
        let content = "";
        let mediaBuffer = null;
        let type = Object.keys(msg.message)[0];

        // Dépaquete récursivement les wrappers
        const UNWRAPPABLE = new Set([
            'ephemeralMessage',
            'viewOnceMessage',
            'viewOnceMessageV2',
            'viewOnceMessageV2Extension',
            'documentWithCaptionMessage',
            'editedMessage',
            'botInvokeMessage'
        ]);
        let safety = 0;
        let currentMsg = { ...msg.message };
        while (UNWRAPPABLE.has(type) && safety++ < 6) {
            const inner = currentMsg[type]?.message;
            if (!inner) break;
            currentMsg = inner;
            type = Object.keys(currentMsg)[0];
        }

        if (type === 'conversation') {
            content = currentMsg.conversation;
        } else if (type === 'extendedTextMessage') {
            content = currentMsg.extendedTextMessage.text;
        } else if (type === 'imageMessage') {
            content = currentMsg.imageMessage.caption || "[Image]";
        } else if (type === 'videoMessage') {
            content = currentMsg.videoMessage.caption || "[Vidéo]";
        } else if (type === 'audioMessage') {
            content = currentMsg.audioMessage?.ptt ? "[Vocal]" : "[Audio]";
        } else if (type === 'stickerMessage') {
            content = "[Sticker]";
        } else if (type === 'documentMessage') {
            content = `[Document] ${currentMsg.documentMessage.fileName || ""}`;
        } else if (type === 'contactMessage') {
            content = `[Contact] ${currentMsg.contactMessage?.displayName || ''}`;
        } else if (type === 'contactsArrayMessage') {
            const names = (currentMsg.contactsArrayMessage?.contacts || []).map(c => c.displayName).filter(Boolean);
            content = `[Contacts] ${names.join(', ')}`;
        } else if (type === 'locationMessage') {
            const lm = currentMsg.locationMessage || {};
            content = `[Localisation] ${lm.degreesLatitude},${lm.degreesLongitude}${lm.name ? ` (${lm.name})` : ''}`;
        } else if (type === 'liveLocationMessage') {
            content = `[Localisation live]`;
        } else if (type === 'pollCreationMessage' || type === 'pollCreationMessageV2' || type === 'pollCreationMessageV3') {
            const poll = currentMsg[type] || {};
            const opts = (poll.options || []).map(o => o.optionName).filter(Boolean);
            content = `[Sondage] ${poll.name || ''}${opts.length ? ` — ${opts.join(' / ')}` : ''}`;
        } else if (type === 'reactionMessage') {
            content = `[Réaction] ${currentMsg.reactionMessage?.text || ''}`;
        } else if (type === 'senderKeyDistributionMessage' || type === 'messageContextInfo') {
            return;
        } else {
            content = `[${type}]`;
        }

        // Téléchargement du média pour le cache
        if (['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage'].includes(type)) {
            try {
                const mm = currentMsg[type];
                const mediaSize = Number(mm?.fileLength || 0);
                const maxBytes = config.antiDeleteMaxMediaBytes || 5 * 1024 * 1024;
                if (mm && mm.mediaKey && mediaSize < maxBytes) {
                    mediaBuffer = await downloadMediaMessage(
                        { ...msg, message: currentMsg },
                        'buffer',
                        {},
                        { 
                            logger,
                            reuploadRequest: sock.updateMediaMessage 
                        }
                    );
                }
            } catch (e) { 
                // Silencieux
            }
        }

        // Nettoyage si dépassement de la limite
        if (messageCache.size >= CACHE_LIMIT) {
            const oldestKey = messageCache.keys().next().value;
            messageCache.delete(oldestKey);
        }

        messageCache.set(id, {
            id,
            chat: from,
            from: participant,
            fromPn: msg.key.participantPn || msg.key.remoteJidAlt || null,
            pushName: msg.pushName || null,
            type,
            content,
            media: mediaBuffer,
            timestamp: msg.messageTimestamp || Math.floor(Date.now() / 1000)
        });

    } catch (e) {
        log.error("[ANTIDELETE] handleUpsert error:", e.message || e);
    }
};

/**
 * Traite les événements messages.update (ProtocolMessage / Revoke différé).
 */
export const handleUpdate = async (sock, updates) => {
    try {
        if (!Array.isArray(updates)) return;
        for (const update of updates) {
            const protocolMsg = update.update?.message?.protocolMessage;
            if (protocolMsg && (protocolMsg.type === 0 || protocolMsg.type === 3 || protocolMsg.type === "REVOKE")) {
                const deletedId = protocolMsg.key?.id;
                if (deletedId) {
                    log.info(`[ANTIDELETE] Suppression détectée dans UPDATE (ID: ${deletedId})`);
                    await reportRevocation(sock, deletedId);
                }
            }
        }
    } catch (e) {
        log.error("[ANTIDELETE] handleUpdate error:", e.message || e);
    }
};

/**
 * Récupère le dernier message supprimé dans un salon (pour la commande !deleted)
 */
export function getLastDeletedMessage(remoteJid) {
    const history = deletedHistory.get(remoteJid);
    if (!history || history.length === 0) return null;
    return history[0];
}

/**
 * Récupère tout l'historique des messages supprimés dans un salon
 */
export function getDeletedHistory(remoteJid) {
    return deletedHistory.get(remoteJid) || [];
}
