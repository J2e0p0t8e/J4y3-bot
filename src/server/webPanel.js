// -----------------------------------------------------------------------------
// webPanel — interface web SECRÈTE servie par le serveur keepAlive.
//
// Accès : https://<ton-service>/<WEB_SECRET_PATH>?key=<WEB_PASSWORD>
//   - chemin secret défini par WEB_SECRET_PATH (ex: "console-j4y3")
//   - mot de passe défini par WEB_PASSWORD
// Si l'une des deux variables manque, le panneau est DÉSACTIVÉ (le serveur ne
// répond alors que le JSON de santé habituel sur toutes les routes).
//
// Affiche en direct : statut du bot, QR code à scanner (rendu dans le
// navigateur), numéro connecté, uptime. Le QR dans le navigateur évite d'avoir
// à lire le terminal Render pour appairer le bot.
// -----------------------------------------------------------------------------

import { timingSafeEqual } from "node:crypto";
import { snapshot } from "./botState.js";

const SECRET = (process.env.WEB_SECRET_PATH || "").trim().replace(/^\/+|\/+$/g, "");
const PASSWORD = process.env.WEB_PASSWORD || "";

export function panelEnabled() {
  return Boolean(SECRET && PASSWORD);
}

// Comparaison à temps constant (évite une attaque temporelle sur le mot de passe).
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  try {
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

/**
 * Traite une requête si elle vise le panneau secret.
 * @returns {boolean} true si la requête a été gérée (keepAlive n'y touche plus).
 */
export function handlePanelRequest(req, res) {
  if (!panelEnabled()) return false;

  const u = new URL(req.url, "http://local");
  const p = u.pathname.replace(/^\/+|\/+$/g, "");

  const isRoot = p === SECRET;
  const isStatus = p === `${SECRET}/status`;
  if (!isRoot && !isStatus) return false;

  const authed = safeEqual(u.searchParams.get("key") || "", PASSWORD);

  if (isStatus) {
    if (!authed) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "unauthorized" }));
      return true;
    }
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, ...snapshot() }));
    return true;
  }

  // Page racine du panneau.
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(authed ? dashboardHtml() : loginHtml());
  return true;
}

function loginHtml() {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Accès</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
background:radial-gradient(1200px 600px at 20% -10%,#1b2a4a,#0a0f1e 60%);color:#e8edf7}
.card{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(14px);
border-radius:20px;padding:32px;width:min(360px,92vw);box-shadow:0 20px 60px rgba(0,0,0,.45)}
h1{font-size:18px;margin:0 0 4px} p{color:#9fb0cc;font-size:13px;margin:0 0 20px}
input{width:100%;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);
background:rgba(0,0,0,.25);color:#fff;font-size:15px;outline:none}
input:focus{border-color:#5b8cff;box-shadow:0 0 0 3px rgba(91,140,255,.25)}
button{width:100%;margin-top:14px;padding:13px;border:0;border-radius:12px;cursor:pointer;font-size:15px;font-weight:600;
color:#07122b;background:linear-gradient(135deg,#7aa7ff,#5b8cff)}
</style></head><body>
<form class="card" onsubmit="event.preventDefault();var k=document.getElementById('k').value;location.search='?key='+encodeURIComponent(k)">
<h1>🔒 Console J4y3-bot</h1><p>Entre le mot de passe d'accès.</p>
<input id="k" type="password" placeholder="Mot de passe" autofocus>
<button type="submit">Entrer</button>
</form></body></html>`;
}

function dashboardHtml() {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Console J4y3-bot</title>
<script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
background:radial-gradient(1200px 700px at 15% -10%,#1b2a4a,#0a0f1e 60%);color:#e8edf7;padding:24px}
.wrap{max-width:560px;margin:0 auto}
h1{font-size:20px;margin:0 0 2px;display:flex;align-items:center;gap:10px}
.sub{color:#9fb0cc;font-size:13px;margin:0 0 22px}
.card{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(14px);
border-radius:20px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.4);margin-bottom:18px}
.badge{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-weight:600;font-size:14px}
.dot{width:9px;height:9px;border-radius:50%}
.row{display:flex;justify-content:space-between;padding:9px 0;border-top:1px solid rgba(255,255,255,.08);font-size:14px}
.row:first-child{border-top:0} .k{color:#9fb0cc} .v{font-weight:600}
#qrbox{display:grid;place-items:center;padding:20px 0 6px}
#qr{background:#fff;padding:14px;border-radius:14px;line-height:0}
.hint{color:#9fb0cc;font-size:13px;text-align:center;margin-top:14px;line-height:1.5}
.hidden{display:none}
</style></head><body><div class="wrap">
<h1>🛰️ Console J4y3-bot</h1>
<p class="sub">Supervision en direct — actualisation automatique</p>

<div class="card">
  <span class="badge" id="badge"><span class="dot" id="dot"></span><span id="st">…</span></span>
  <div style="margin-top:18px">
    <div class="row"><span class="k">Numéro du bot</span><span class="v" id="me">—</span></div>
    <div class="row"><span class="k">Connecté depuis</span><span class="v" id="since">—</span></div>
    <div class="row"><span class="k">Uptime serveur</span><span class="v" id="up">—</span></div>
  </div>
</div>

<div class="card hidden" id="qrcard">
  <div style="font-weight:600;font-size:15px">📲 Appairage WhatsApp</div>
  <div id="qrbox"><div id="qr"></div></div>
  <div class="hint">WhatsApp → <b>Appareils connectés</b> → <b>Connecter un appareil</b>, puis scanne ce QR.<br>Il se rafraîchit tout seul.</div>
</div>

</div><script>
var qs=location.search, base=location.pathname.replace(/\\/+$/,'');
var COLORS={"connecté":"#2bd576","qr":"#ffc34d","fermé":"#ff6b6b","démarrage":"#8aa0c6"};
var lastQr=null, qrObj=null;
function fmtAgo(ts){ if(!ts)return "—"; var s=Math.floor((Date.now()-ts)/1000);
  var h=Math.floor(s/3600),m=Math.floor((s%3600)/60); return h>0?(h+"h"+String(m).padStart(2,"0")):(m+" min"); }
async function tick(){
  try{
    var r=await fetch(base+"/status"+qs,{cache:"no-store"});
    if(!r.ok)return;
    var s=await r.json();
    document.getElementById("st").textContent=s.status;
    var c=COLORS[s.status]||"#8aa0c6";
    document.getElementById("dot").style.background=c;
    document.getElementById("badge").style.color=c;
    document.getElementById("me").textContent=s.me?("+"+String(s.me).split("@")[0].split(":")[0]):"—";
    document.getElementById("since").textContent=fmtAgo(s.connectedAt);
    document.getElementById("up").textContent=fmtAgo(s.startedAt);
    var qrcard=document.getElementById("qrcard");
    if(s.qr){
      qrcard.classList.remove("hidden");
      if(s.qr!==lastQr){ lastQr=s.qr; document.getElementById("qr").innerHTML="";
        qrObj=new QRCode(document.getElementById("qr"),{text:s.qr,width:240,height:240,correctLevel:QRCode.CorrectLevel.L}); }
    } else { qrcard.classList.add("hidden"); lastQr=null; }
  }catch(e){}
}
tick(); setInterval(tick,3000);
</script></body></html>`;
}
