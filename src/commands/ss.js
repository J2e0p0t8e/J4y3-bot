import axios from 'axios';
import { log } from '../utils/logger.js';
import { uploadBinary, isConfigured } from '../services/cloudinary.js';

const BRAND = 'Th3-H4ck-b0T'; // Custom brand

export default {
    name: 'ss',
    description: 'Capture l\'image pleine page (scroll complet) d\'un site web.',
    usage: '!ss <url>',
    category: "Utilitaires & Sécurité",
    allowMembers: true,
    async execute({ sock, msg, args }) {
        const remoteJid = msg.key.remoteJid;
        const url = args[0];

        if (!url) {
            return await sock.sendMessage(remoteJid, { text: "❌ Veuillez fournir une URL valide. Exemple: `!ss https://google.com`" }, { quoted: msg });
        }

        // Vérification basique de l'URL
        if (!url.startsWith('http')) {
            return await sock.sendMessage(remoteJid, { text: "❌ L'URL doit commencer par http:// ou https://" }, { quoted: msg });
        }

        try {
            log.info(`[SS] Tentative de capture pour: ${url}`);
            
            // Signalement visuel
            try { await sock.sendMessage(remoteJid, { react: { text: "📸", key: msg.key } }); } catch (e) {}

            // API Microlink : fullPage=true => scrolle la page entière et renvoie une image longue.
            // waitForTimeout=8000 => laisse charger les sites dynamiques (React, animations) avant la capture.
            const apiUrl = `https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&fullPage=true&meta=false&waitForTimeout=8000`;
            
            const apiRes = await axios.get(apiUrl, { timeout: 25000 });
            
            if (!apiRes.data || !apiRes.data.data || !apiRes.data.data.screenshot || !apiRes.data.data.screenshot.url) {
                throw new Error("L'API n'a pas pu générer l'image.");
            }

            const imageUrl = apiRes.data.data.screenshot.url;
            const imageRes = await axios.get(imageUrl, { responseType: "arraybuffer", timeout: 15000 });
            const imgBuffer = Buffer.from(imageRes.data, "binary");

            await sock.sendMessage(
                remoteJid,
                {
                    image: imgBuffer,
                    caption: `╭───────◇\n│ 🤖 *${BRAND} SS-WEB* 🤖\n╰───────◇\n\n🔗 *URL:* ${url}\n📜 *Capture:* pleine page (scroll complet)\n\n> © ${BRAND}`,
                },
                { quoted: msg }
            );

            try { await sock.sendMessage(remoteJid, { react: { text: "✅", key: msg.key } }); } catch (e) {}

            // Archivage Cloudinary (non-bloquant) : lien permanent de la capture.
            if (isConfigured()) {
                try {
                    const up = await uploadBinary(imgBuffer, `ss-${Date.now()}.png`, "ss");
                    if (up.ok && up.url) {
                        await sock.sendMessage(remoteJid, { text: `🗄️ *Lien permanent (Cloudinary):*\n${up.url}` }, { quoted: msg });
                    }
                } catch (e) { log.warn?.(`[SS] Archivage Cloudinary ignoré: ${e.message}`); }
            }
        } catch (error) {
            log.error(`[SS] Error: ${error.message}`);
            try { await sock.sendMessage(remoteJid, { react: { text: "❌", key: msg.key } }); } catch (e) {}
            await sock.sendMessage(remoteJid, { text: `❌ Impossible de capturer ce site. Erreur: ${error.message}` }, { quoted: msg });
        }
    }
};
