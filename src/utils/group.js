import NodeCache from "node-cache";
import { normalizeId } from "../services/authService.js";
import { log } from "./logger.js";

// Cache des métadonnées de groupe : sans ça, chaque message/commande de groupe
// déclenchait un appel réseau sock.groupMetadata() — exactement le motif de
// trafic qui provoque les bans. TTL court pour rester à jour sur les
// promotions/rétrogradations d'admin.
const metadataCache = new NodeCache({ stdTTL: 300, checkperiod: 120 });

/**
 * Récupère les métadonnées d'un groupe avec cache.
 * Sert aussi de `cachedGroupMetadata` pour Baileys (voir connection.js).
 */
export async function getGroupMetadata(sock, jid) {
  if (!jid || !jid.endsWith("@g.us")) return null;
  const cached = metadataCache.get(jid);
  if (cached) return cached;
  try {
    const meta = await sock.groupMetadata(jid);
    if (meta) metadataCache.set(jid, meta);
    return meta;
  } catch (err) {
    log.error(`Impossible de récupérer les métadonnées du groupe ${jid}:`, err.message || err);
    return null;
  }
}

/** Invalide le cache d'un groupe (à appeler sur groups.update / participants.update). */
export function invalidateGroupMetadata(jid) {
  if (jid) metadataCache.del(jid);
}

/** Fournit une fonction compatible avec l'option `cachedGroupMetadata` de Baileys. */
export function cachedGroupMetadata(jid) {
  return metadataCache.get(jid);
}

/** Liste des JID des administrateurs d'un groupe. */
export function getAdminJids(metadata) {
  if (!metadata?.participants) return [];
  return metadata.participants
    .filter((p) => p.admin === "admin" || p.admin === "superadmin")
    .map((p) => p.id);
}

/**
 * Teste si un identifiant fait partie d'une liste de JID, en comparant les
 * numéros nus (robuste aux différences PN/LID/device).
 */
export function jidMatchesAny(target, jidList) {
  const targetPn = normalizeId(target);
  if (!targetPn) return false;
  return jidList.some((jid) => normalizeId(jid) === targetPn);
}

/** L'expéditeur est-il administrateur du groupe (comparaison LID/PN-safe) ? */
export function isGroupAdmin(metadata, sender) {
  return jidMatchesAny(sender, getAdminJids(metadata));
}

/** Le bot est-il administrateur du groupe ? */
export function isBotAdmin(sock, metadata) {
  const botId = sock?.user?.id;
  const botLid = sock?.user?.lid;
  const admins = getAdminJids(metadata);
  return jidMatchesAny(botId, admins) || (botLid && jidMatchesAny(botLid, admins));
}
