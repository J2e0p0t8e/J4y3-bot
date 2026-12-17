import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { config } from "../config.js";
import { log } from "../utils/logger.js";
import { writeJsonAtomic } from "../utils/atomicWrite.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, "../data/authorized_users.json");

// Ensemble des identifiants/numéros autorisés en mémoire
let authorizedUsers = new Set();

/**
 * Extrait le "numéro nu" d'un JID/identifiant WhatsApp.
 * Retire le device (`:12`), le domaine (`@s.whatsapp.net`, `@lid`, `@g.us`),
 * et tout ce qui n'est pas un chiffre. Utilisé pour comparer des identités
 * quel que soit leur espace de nommage (PN vs LID).
 */
export function normalizeId(jid) {
  if (!jid) return "";
  return String(jid).split("@")[0].split(":")[0].replace(/\D/g, "");
}

/**
 * Charge les utilisateurs autorisés depuis le fichier JSON
 */
export function loadAuthorizedUsers() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf-8");
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        authorizedUsers = new Set(list.map(normalizeId).filter(Boolean));
      }
    } else {
      saveAuthorizedUsers();
    }
    log.info(`${authorizedUsers.size} utilisateur(s) autorisé(s) en DM chargé(s).`);
  } catch (err) {
    log.error("Erreur lors du chargement des utilisateurs autorisés:", err);
    authorizedUsers = new Set();
  }
}

/**
 * Sauvegarde la liste dans le fichier JSON
 */
function saveAuthorizedUsers() {
  try {
    writeJsonAtomic(DATA_FILE, Array.from(authorizedUsers));
  } catch (err) {
    log.error("Erreur lors de la sauvegarde des utilisateurs autorisés:", err);
  }
}

/** Liste des numéros nus reconnus comme propriétaire (contrôle d'accès). */
function ownerNumberSet() {
  const list = Array.isArray(config.ownerNumbers)
    ? config.ownerNumbers
    : [config.ownerNumber];
  return new Set(list.map(normalizeId).filter(Boolean));
}

/**
 * Vérifie si l'expéditeur est le propriétaire / admin du bot
 */
export function isOwner(sock, sender, msg) {
  if (msg?.key?.fromMe) return true;

  const senderPn = normalizeId(sender);
  if (!senderPn) return false;

  // Numéro du bot lui-même
  const botPn = normalizeId(sock?.user?.id);
  if (botPn && senderPn === botPn) return true;

  return ownerNumberSet().has(senderPn);
}

/**
 * Vérifie si un utilisateur est autorisé à discuter avec le bot en DM
 */
export function isUserAuthorized(sock, sender, msg) {
  if (isOwner(sock, sender, msg)) return true;
  const senderPn = normalizeId(sender);
  return senderPn ? authorizedUsers.has(senderPn) : false;
}

/**
 * Autorise un utilisateur pour les discussions privées (DM)
 */
export function authorizeUser(jid) {
  const clean = normalizeId(jid);
  if (clean) {
    authorizedUsers.add(clean);
    saveAuthorizedUsers();
  }
  return clean;
}

/**
 * Retire l'autorisation d'un utilisateur
 */
export function unauthorizeUser(jid) {
  const clean = normalizeId(jid);
  if (clean) {
    authorizedUsers.delete(clean);
    saveAuthorizedUsers();
  }
  return clean;
}

/**
 * Liste tous les utilisateurs autorisés
 */
export function getAuthorizedUsers() {
  return Array.from(authorizedUsers);
}

// Initialiser le chargement au démarrage
loadAuthorizedUsers();
