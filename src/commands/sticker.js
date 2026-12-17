import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import ffmpegPath from "ffmpeg-static";
import pino from "pino";
import { log } from "../utils/logger.js";

const execFileAsync = promisify(execFile);
const silentLogger = pino({ level: "silent" });

// Filtre commun image/vidéo → WebP 320x320 transparent.
const WEBP_FILTER =
  "scale='min(320,iw)':min'(320,ih)':force_original_aspect_ratio=decrease,fps=15," +
  "pad=320:320:-1:-1:color=white@0.0,split [a][b];" +
  "[a] palettegen=reserve_transparent=on:transparency_color=ffffff [p];[b][p] paletteuse";

export default {
  name: 'sticker',
  aliases: ['s', 'stiker'],
  description: 'Transforme une image ou une courte vidéo en Sticker WhatsApp.',
  usage: '!sticker (en réponse à une image/vidéo)',
  category: "Utilitaires & Sécurité",
  allowMembers: true,
  async execute({ sock, msg }) {
    const remoteJid = msg.key.remoteJid;

    const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
    const quoted = contextInfo?.quotedMessage;

    const directImage = msg.message?.imageMessage;
    const directVideo = msg.message?.videoMessage;
    const isImage = directImage || quoted?.imageMessage;
    const isVideo = directVideo || quoted?.videoMessage;

    if (!isImage && !isVideo) {
      return await sock.sendMessage(remoteJid, { text: '❌ Répondez à une image ou une vidéo avec !sticker.' }, { quoted: msg });
    }

    // Message porteur du média, avec sa clé (nécessaire pour le re-upload si l'URL a expiré).
    const targetMsg = (directImage || directVideo)
      ? msg
      : { key: { ...msg.key, id: contextInfo.stanzaId }, message: quoted };

    const uid = randomUUID();
    const tmpIn = path.join(os.tmpdir(), `sticker_in_${uid}`);
    const tmpOut = path.join(os.tmpdir(), `sticker_out_${uid}.webp`);

    try {
      await sock.sendMessage(remoteJid, { react: { text: "⏳", key: msg.key } });

      const buffer = await downloadMediaMessage(targetMsg, 'buffer', {}, {
        logger: silentLogger,
        reuploadRequest: sock.updateMediaMessage,
      });
      fs.writeFileSync(tmpIn, buffer);

      const ffmpegArgs = isImage
        ? ['-i', tmpIn, '-vcodec', 'libwebp', '-filter:v', WEBP_FILTER, '-f', 'webp', tmpOut]
        : ['-i', tmpIn, '-vcodec', 'libwebp', '-filter:v', WEBP_FILTER, '-loop', '0', '-ss', '00:00:00', '-t', '00:00:05', '-preset', 'default', '-an', '-vsync', '0', tmpOut];

      await execFileAsync(ffmpegPath, ffmpegArgs);

      const stickerBuffer = fs.readFileSync(tmpOut);
      await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
      await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } });
    } catch (err) {
      log.error(`[STICKER] Erreur: ${err.message}`);
      await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } });
      await sock.sendMessage(remoteJid, { text: `❌ Erreur de conversion : ${err.message}` }, { quoted: msg });
    } finally {
      // Nettoyage systématique, y compris en cas d'échec (évite la fuite disque /tmp).
      for (const f of [tmpIn, tmpOut]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignore */ }
      }
    }
  }
};
