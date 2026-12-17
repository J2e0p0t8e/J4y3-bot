import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegStatic from "ffmpeg-static";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOOL_DIR = path.join(__dirname, "..", "tools", "mediapulse");
const RUN_PY = path.join(TOOL_DIR, "run.py");

// Binaire Python du serveur (Linux : python3). Surchargeable via .env.
const PYTHON_BIN = process.env.PYTHON_BIN || "python3";

// Chemin du binaire ffmpeg fourni par ffmpeg-static (ou .env FFMPEG_PATH).
// Transmis au Python pour la fusion/MP3 car Render n'a pas de ffmpeg systeme.
const FFMPEG_PATH = process.env.FFMPEG_PATH || ffmpegStatic || "";

/**
 * Traduit un mot-clé utilisateur en format du downloader + nature du média.
 * Défaut : vidéo 720p (bon compromis taille/qualité pour WhatsApp).
 */
export function resolveFormat(arg) {
  const a = (arg || "").toLowerCase();
  if (["audio", "mp3", "son", "musique", "music"].includes(a)) return { fmt: "mp3", kind: "audio" };
  if (["1080", "1080p", "fhd", "fullhd"].includes(a)) return { fmt: "1080p", kind: "video" };
  if (["best", "max", "4k", "2160p"].includes(a)) return { fmt: "best", kind: "video" };
  if (["480", "480p", "sd"].includes(a)) return { fmt: "480p", kind: "video" };
  // "", "video", "mp4", "hd", "720", "720p" → défaut vidéo 720p
  return { fmt: "720p", kind: "video" };
}

/**
 * Lance le téléchargeur Python et renvoie le résultat parsé.
 * @returns {Promise<{chemin_fichier, nom_fichier, taille_octets, taille_texte, titre}>}
 */
export function telecharger(url, fmt, { timeoutMs = 240000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON_BIN, [RUN_PY, url, fmt], {
      cwd: TOOL_DIR,
      env: { ...process.env, FFMPEG_PATH },
    });

    let out = "";
    let err = "";
    let settled = false;
    const finish = (fn, v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(v);
    };

    const timer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch { /* ignore */ }
      finish(reject, new Error("Délai dépassé (téléchargement trop long)."));
    }, timeoutMs);

    child.stdout.on("data", (d) => { out += d.toString(); });
    child.stderr.on("data", (d) => { err += d.toString(); });

    child.on("error", (e) => {
      finish(reject, new Error(
        e.code === "ENOENT"
          ? "Python introuvable sur le serveur. Installe python3 (ou définis PYTHON_BIN dans .env)."
          : e.message
      ));
    });

    child.on("close", () => {
      // Le résultat est la dernière ligne non vide de stdout (une ligne JSON).
      const line = out.trim().split("\n").filter(Boolean).pop();
      if (!line) {
        return finish(reject, new Error(err.trim().slice(-300) || "Aucune sortie du téléchargeur."));
      }
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        return finish(reject, new Error("Réponse illisible du téléchargeur."));
      }
      if (!parsed.ok) return finish(reject, new Error(parsed.error || "Échec du téléchargement."));
      finish(resolve, parsed);
    });
  });
}
