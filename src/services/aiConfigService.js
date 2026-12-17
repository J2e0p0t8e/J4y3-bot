import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { config } from "../config.js";
import { log } from "../utils/logger.js";
import { writeJsonAtomic } from "../utils/atomicWrite.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, "../data/ai_config.json");

export function loadAiConfig() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf-8");
      const data = JSON.parse(raw);
      if (data.aiAutoReply !== undefined) config.aiAutoReply = data.aiAutoReply;
      if (Array.isArray(data.aiAllowedNumbers)) config.aiAllowedNumbers = data.aiAllowedNumbers;
      if (Array.isArray(data.aiBlockedNumbers)) config.aiBlockedNumbers = data.aiBlockedNumbers;
      if (Array.isArray(data.aiRomanticNumbers)) config.aiRomanticNumbers = data.aiRomanticNumbers;
    }
  } catch (err) {
    log.error("Erreur chargement ai_config.json:", err);
  }
}

export function saveAiConfig() {
  try {
    const dataToSave = {
      aiAutoReply: config.aiAutoReply,
      aiAllowedNumbers: config.aiAllowedNumbers,
      aiBlockedNumbers: config.aiBlockedNumbers,
      aiRomanticNumbers: config.aiRomanticNumbers
    };

    writeJsonAtomic(DATA_FILE, dataToSave);
  } catch (err) {
    log.error("Erreur sauvegarde ai_config.json:", err);
  }
}
