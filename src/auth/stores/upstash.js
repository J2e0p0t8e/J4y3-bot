// -----------------------------------------------------------------------------
// Store Upstash Redis (REST) — clé→valeur persistant, 0 dépendance (fetch natif).
//
// Toute la session est rangée dans UN SEUL hash Redis (champ = clé Baileys),
// ce qui rend l'effacement atomique (DEL hash) et limite le nombre de clés.
//
// Variables d'environnement :
//   UPSTASH_REDIS_REST_URL    (ex: https://xxxx.upstash.io)
//   UPSTASH_REDIS_REST_TOKEN  (jeton REST)
//   SESSION_ID                (optionnel, défaut "j4y3" — pour isoler plusieurs bots)
// -----------------------------------------------------------------------------

export function createUpstashStore({ url, token, sessionId = "j4y3" }) {
  const base = String(url).replace(/\/+$/, "");
  const hash = `baileys:${sessionId}`;

  async function cmd(args) {
    const res = await fetch(base, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      throw new Error(`Upstash ${res.status}: ${await res.text()}`);
    }
    const json = await res.json();
    if (json.error) throw new Error(`Upstash: ${json.error}`);
    return json.result;
  }

  return {
    async get(key) {
      const r = await cmd(["HGET", hash, key]);
      return r ?? null; // null si champ absent
    },
    async set(key, value) {
      await cmd(["HSET", hash, key, value]);
    },
    async del(key) {
      await cmd(["HDEL", hash, key]);
    },
    async clear() {
      await cmd(["DEL", hash]);
    },
  };
}
