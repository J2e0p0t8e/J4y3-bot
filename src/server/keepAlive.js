// -----------------------------------------------------------------------------
// keepAlive — petit serveur HTTP de santé + auto-ping anti-veille.
//
// Pourquoi : un hébergeur type Render (plan gratuit) exige un port HTTP ouvert
// et met le service en veille après ~15 min sans requête. Ce module :
//   1. ouvre un serveur HTTP minimal (module natif, aucune dépendance) qui
//      répond 200 sur /, /ping, /health — c'est la cible du ping ;
//   2. se ping lui-même à intervalle régulier (filet de secours) si
//      KEEP_ALIVE_URL est défini.
//
// Le vrai garde-fou reste un pinger EXTERNE (UptimeRobot, cron-job.org) qui
// frappe l'URL publique toutes les ~10 min : lui seul réveille un service déjà
// endormi. L'auto-ping interne ne suffit pas seul (un process endormi ne peut
// plus se pinger). Les deux ensemble = ceinture + bretelles.
// -----------------------------------------------------------------------------

import http from "node:http";
import { log } from "../utils/logger.js";
import { handlePanelRequest, panelEnabled } from "./webPanel.js";

let server = null;
let pingTimer = null;
const startedAt = Date.now();

function uptimeStr() {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

/**
 * Démarre le serveur de santé et, si configuré, l'auto-ping interne.
 * Idempotent : un second appel ne crée pas de doublon.
 */
export function startKeepAlive() {
  if (server) return server;

  const port = Number(process.env.PORT) || 3000;

  server = http.createServer((req, res) => {
    // L'interface web secrète intercepte d'abord ses propres routes ; sinon on
    // sert la réponse de santé générique (cible du ping anti-veille).
    try {
      if (handlePanelRequest(req, res)) return;
    } catch (e) {
      log.warn?.(`[webPanel] ${e?.message || e}`);
    }

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        bot: "J4y3-Bot",
        status: "alive",
        uptime: uptimeStr(),
        ts: new Date().toISOString(),
      })
    );
  });

  // 0.0.0.0 : nécessaire sur un PaaS (Render écoute sur toutes les interfaces).
  server.listen(port, "0.0.0.0", () => {
    log.success(`[keepAlive] Serveur de santé sur le port ${port}`);
    if (panelEnabled()) {
      log.success(`[webPanel] Console secrète active sur /${(process.env.WEB_SECRET_PATH || "").trim()}`);
    }
  });

  server.on("error", (err) => {
    log.error("[keepAlive] Erreur serveur HTTP:", err?.message || err);
  });

  // --- Auto-ping interne (filet de secours) ---
  const selfUrl = (process.env.KEEP_ALIVE_URL || "").trim();
  const intervalMs =
    Number(process.env.KEEP_ALIVE_INTERVAL_MS) || 13 * 60 * 1000; // 13 min

  if (selfUrl) {
    pingTimer = setInterval(async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 15000);
        const r = await fetch(selfUrl, { signal: ctrl.signal });
        clearTimeout(t);
        log.info?.(`[keepAlive] auto-ping ${selfUrl} -> ${r.status}`);
      } catch (e) {
        log.warn?.(`[keepAlive] auto-ping échoué: ${e?.message || e}`);
      }
    }, intervalMs);
    pingTimer.unref?.(); // ne bloque pas l'arrêt du process
    log.info?.(
      `[keepAlive] auto-ping actif vers ${selfUrl} toutes les ${Math.round(
        intervalMs / 60000
      )} min`
    );
  } else {
    log.info?.(
      "[keepAlive] KEEP_ALIVE_URL non défini : auto-ping interne désactivé " +
        "(prévoir un pinger externe type UptimeRobot)."
    );
  }

  return server;
}

export function stopKeepAlive() {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  if (server) server.close();
  server = null;
}
