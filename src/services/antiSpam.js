import { config } from "../config.js";
import { log } from "../utils/logger.js";
import { getGroupMetadata, getAdminJids, isBotAdmin, isGroupAdmin } from "../utils/group.js";

// Stockage en mémoire des horodatages de messages par (groupe + expéditeur)
const messageHistory = new Map();

// 🧹 Anti-fuite mémoire : sans ça, chaque couple (groupe, expéditeur) laissait
// une clé résidente à vie même après l'arrêt du spam. On balaie périodiquement
// et on supprime les clés dont tous les horodatages sont expirés.
const SWEEP_INTERVAL_MS = 5 * 60 * 1000; // 5 min
const sweepTimer = setInterval(() => {
  const now = Date.now();
  const windowMs = config.spamTimeWindowMs || 180000;
  for (const [key, timestamps] of messageHistory) {
    const live = timestamps.filter((ts) => now - ts < windowMs);
    if (live.length === 0) messageHistory.delete(key);
    else if (live.length !== timestamps.length) messageHistory.set(key, live);
  }
}, SWEEP_INTERVAL_MS);
if (typeof sweepTimer.unref === "function") sweepTimer.unref();

export async function checkAndProcessAntiSpam({ sock, remoteJid, sender }) {
  try {
    if (!config.antiSpamEnabled || !remoteJid.endsWith("@g.us")) return false;

    const metadata = await getGroupMetadata(sock, remoteJid);
    if (!metadata || !metadata.participants) return false;

    // L'anti-spam n'agit que si le bot est administrateur (il doit pouvoir verrouiller).
    if (!isBotAdmin(sock, metadata)) return false;

    // Les admins ne sont jamais considérés comme spammeurs.
    if (isGroupAdmin(metadata, sender)) return false;

    const adminJids = getAdminJids(metadata);

    // Historique glissant des horodatages pour cet expéditeur.
    const now = Date.now();
    const historyKey = `${remoteJid}_${sender}`;
    let timestamps = (messageHistory.get(historyKey) || []).filter((ts) => now - ts < config.spamTimeWindowMs);
    timestamps.push(now);
    messageHistory.set(historyKey, timestamps);

    if (timestamps.length <= config.spamMaxMessages) return false;

    log.warn(`Spam détecté de ${sender} dans ${remoteJid} (${timestamps.length} msg en < 3 min)`);
    messageHistory.delete(historyKey);

    try {
      await sock.groupSettingUpdate(remoteJid, "announcement");
      log.success(`Groupe ${remoteJid} verrouillé automatiquement (announcement).`);
    } catch (lockError) {
      log.error("Échec du verrouillage du groupe:", lockError);
    }

    const mentions = Array.from(new Set([sender, ...adminJids]));
    const adminTags = adminJids.map((jid) => `• @${jid.split("@")[0]}`).join("\n");

    const alertText =
      `🚨 *ALERTE ANTI-SPAM - GROUPE VERROUILLÉ* 🚨\n\n` +
      `⚠️ @${sender.split("@")[0]} a envoyé plus de ${config.spamMaxMessages} messages en moins de 3 minutes.\n\n` +
      `🔒 *Le groupe a été automatiquement verrouillé.*\n\n` +
      `📢 *Administrateurs :*\n${adminTags}\n\n` +
      `💡 _Utilisez \`${config.prefix}unlock\` pour ré-ouvrir le groupe._`;

    await sock.sendMessage(remoteJid, { text: alertText, mentions });
    return true;
  } catch (error) {
    log.error("Erreur dans le service anti-spam:", error);
    return false;
  }
}
