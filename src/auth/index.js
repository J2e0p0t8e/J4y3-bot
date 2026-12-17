// -----------------------------------------------------------------------------
// getAuthState — choisit le magasin de session selon l'environnement.
//
//   1. UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN -> Upstash Redis
//   2. SUPABASE_URL + SUPABASE_KEY                        -> Supabase
//   3. sinon                                              -> disque local
//
// Retourne toujours { state, saveCreds, clear } :
//   - clear() efface TOUTE la session (store distant, ou dossier local),
//     à appeler sur un "loggedOut" pour repartir sur un QR propre.
// -----------------------------------------------------------------------------

import { useMultiFileAuthState } from "@whiskeysockets/baileys";
import { rm } from "node:fs/promises";
import { config } from "../config.js";
import { log } from "../utils/logger.js";
import { makeRemoteAuthState } from "./remoteAuthState.js";
import { createUpstashStore } from "./stores/upstash.js";
import { createSupabaseStore } from "./stores/supabase.js";

export async function getAuthState() {
  const sessionId = (process.env.SESSION_ID || "j4y3").trim();

  const upUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upTok = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upUrl && upTok) {
    log.info(`[auth] Session persistée via Upstash Redis (id="${sessionId}").`);
    const store = createUpstashStore({ url: upUrl, token: upTok, sessionId });
    return makeRemoteAuthState(store);
  }

  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_KEY;
  if (sbUrl && sbKey) {
    log.info(`[auth] Session persistée via Supabase (id="${sessionId}").`);
    const store = createSupabaseStore({ url: sbUrl, key: sbKey, sessionId });
    return makeRemoteAuthState(store);
  }

  log.info(`[auth] Session locale (dossier ${config.sessionDir}).`);
  const local = await useMultiFileAuthState(config.sessionDir);
  return {
    ...local,
    clear: async () => {
      await rm(config.sessionDir, { recursive: true, force: true });
    },
  };
}
