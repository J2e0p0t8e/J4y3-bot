import pino from "pino";
import chalk from "chalk";
import { config } from "../config.js";

export const logger = pino({
  level: config.logLevel
});

export const log = {
  info: (msg) => console.log(`${chalk.cyan("[Th3-H4ck-b0T INFO]")} ${msg}`),
  success: (msg) => console.log(`${chalk.green("[Th3-H4ck-b0T SUCCESS]")} ${msg}`),
  warn: (msg) => console.log(`${chalk.yellow("[Th3-H4ck-b0T WARN]")} ${msg}`),
  error: (msg, err = "") => console.error(`${chalk.red("[Th3-H4ck-b0T ERROR]")} ${msg}`, err),
  cmd: (sender, cmdName) => console.log(`${chalk.magenta("[Th3-H4ck-b0T CMD]")} ${chalk.bold(cmdName)} par ${chalk.gray(sender)}`),
  qr: () => console.log(`${chalk.green.bold(`\n💀 ${config.botName.toUpperCase()} - SCANNEZ LE QR CODE CI-DESSOUS AVEC WHATSAPP :\n`)}`)
};
