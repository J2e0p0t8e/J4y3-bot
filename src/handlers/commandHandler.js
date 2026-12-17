import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { log } from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CommandHandler {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
  }

  async loadCommands() {
    const commandsDir = path.join(__dirname, "../commands");
    const files = fs.readdirSync(commandsDir).filter(file => file.endsWith(".js"));

    this.commands.clear();
    this.aliases.clear();

    for (const file of files) {
      try {
        const filePath = path.join(commandsDir, file);
        const fileUrl = pathToFileURL(filePath).href;
        const commandModule = await import(fileUrl);
        const command = commandModule.default;

        if (command && command.name) {
          this.commands.set(command.name.toLowerCase(), command);
          
          if (command.aliases && Array.isArray(command.aliases)) {
            command.aliases.forEach(alias => {
              const a = alias.toLowerCase();
              // Ne pas enregistrer un alias qui porte le nom d'une vraie commande :
              // getCommand() résout les noms avant les alias, l'alias serait mort
              // et masquerait silencieusement la commande homonyme.
              if (this.commands.has(a)) {
                log.warn(`Alias '${a}' de '${command.name}' ignoré (collision avec une commande existante).`);
                return;
              }
              this.aliases.set(a, command.name.toLowerCase());
            });
          }
        }
      } catch (error) {
        log.error(`Erreur lors du chargement de la commande ${file}:`, error);
      }
    }

    // Passe finale : purge les alias qui collisionnent avec un nom de commande
    // (couvre le cas où l'alias a été enregistré avant que la commande homonyme
    // ne soit chargée, l'ordre de lecture du dossier étant alphabétique).
    for (const alias of [...this.aliases.keys()]) {
      if (this.commands.has(alias)) this.aliases.delete(alias);
    }

    log.info(`${this.commands.size} commande(s) chargée(s) avec succès !`);
  }

  getCommand(commandName) {
    const name = commandName.toLowerCase();
    if (this.commands.has(name)) {
      return this.commands.get(name);
    }
    if (this.aliases.has(name)) {
      const targetName = this.aliases.get(name);
      return this.commands.get(targetName);
    }
    return null;
  }
}
