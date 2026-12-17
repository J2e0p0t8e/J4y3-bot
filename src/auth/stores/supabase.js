// -----------------------------------------------------------------------------
// Store Supabase (PostgREST) — clé→valeur persistant, 0 dépendance (fetch natif).
//
// Prérequis : créer la table une fois (SQL Editor de Supabase) :
//
//   create table if not exists whatsapp_auth (
//     session text not null,
//     k       text not null,
//     v       text,
//     primary key (session, k)
//   );
//   alter table whatsapp_auth enable row level security;
//   -- Accès réservé à la clé service_role (le bot l'utilise côté serveur) :
//   create policy "service_role_all" on whatsapp_auth
//     for all to service_role using (true) with check (true);
//
// Variables d'environnement :
//   SUPABASE_URL   (ex: https://xxxx.supabase.co)
//   SUPABASE_KEY   (clé service_role — JAMAIS la clé anon côté serveur)
//   SESSION_ID     (optionnel, défaut "j4y3")
// -----------------------------------------------------------------------------

export function createSupabaseStore({ url, key, sessionId = "j4y3" }) {
  const base = `${String(url).replace(/\/+$/, "")}/rest/v1/whatsapp_auth`;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  const q = (s) => encodeURIComponent(s);

  async function req(method, path, body, extraHeaders = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...headers, ...extraHeaders },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  return {
    async get(k) {
      const res = await req(
        "GET",
        `?session=eq.${q(sessionId)}&k=eq.${q(k)}&select=v`
      );
      const rows = await res.json();
      return rows?.[0]?.v ?? null;
    },
    async set(k, v) {
      // Upsert : resolution=merge-duplicates sur la PK (session, k).
      await req("POST", "", [{ session: sessionId, k, v }], {
        Prefer: "resolution=merge-duplicates",
      });
    },
    async del(k) {
      await req("DELETE", `?session=eq.${q(sessionId)}&k=eq.${q(k)}`);
    },
    async clear() {
      await req("DELETE", `?session=eq.${q(sessionId)}`);
    },
  };
}
