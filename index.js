process.env.TZ = "Africa/Porto-Novo";
import "dotenv/config";
import { CommandHandler } from "./src/handlers/commandHandler.js";
import { connectToWhatsApp } from "./src/connection.js";
import { log } from "./src/utils/logger.js";
import { config } from "./src/config.js";
import { loadAiConfig } from "./src/services/aiConfigService.js";
import { startKeepAlive } from "./src/server/keepAlive.js";

loadAiConfig();

// Filets de sécurité : un rejet/exception non capturé ne doit pas tuer
// silencieusement le bot. On journalise et on laisse le process vivant
// (Baileys gère ses propres reconnexions).
process.on("unhandledRejection", (reason) => {
  log.error("[UNHANDLED REJECTION]", reason?.message || reason);
});
process.on("uncaughtException", (err) => {
  log.error("[UNCAUGHT EXCEPTION]", err?.message || err);
});

async function startBot() {
  console.clear();
  console.log("==========================================");
  console.log(`💀 DÉMARRAGE DU BOT : ${config.botName.toUpperCase()}`);
  console.log("==========================================");

  try {
    // Serveur de santé + anti-veille (requis sur Render/PaaS, inoffensif sur VPS).
    startKeepAlive();

    const commandHandler = new CommandHandler();
    await commandHandler.loadCommands();
    await connectToWhatsApp(commandHandler);
  } catch (error) {
    log.error(`Erreur critique lors du démarrage de ${config.botName}:`, error);
    process.exit(1);
  }
}

startBot();
