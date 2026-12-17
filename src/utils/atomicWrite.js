import fs from "fs";
import path from "path";

/**
 * Écriture atomique d'un fichier : on écrit d'abord dans un fichier temporaire
 * du même dossier, puis on le renomme sur la cible. `fs.renameSync` est atomique
 * sur le même système de fichiers, donc un lecteur ne voit JAMAIS un fichier
 * à moitié écrit — et un crash en cours d'écriture ne corrompt pas la cible
 * existante (seul le .tmp est perdu).
 *
 * @param {string} filePath Chemin de destination.
 * @param {string} data Contenu à écrire.
 */
export function writeFileAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  // Nom de temp unique (évite les collisions entre deux écritures concurrentes).
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmp, data, "utf-8");
    fs.renameSync(tmp, filePath);
  } catch (err) {
    // Nettoyage best-effort du temporaire en cas d'échec.
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

/** Raccourci : sérialise un objet en JSON indenté puis l'écrit atomiquement. */
export function writeJsonAtomic(filePath, obj) {
  writeFileAtomic(filePath, JSON.stringify(obj, null, 2));
}
