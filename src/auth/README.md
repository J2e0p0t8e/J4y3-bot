# Persistance de la session WhatsApp

Baileys stocke la session (identifiants + clés Signal) pour éviter de rescanner
le QR à chaque démarrage. Par défaut c'est écrit sur le **disque local**
(`auth_info_baileys/`). Sur un hébergeur à **disque éphémère** (Render gratuit,
Railway, Fly sans volume…), ce dossier est **effacé à chaque redéploiement** →
il faut persister la session **hors du disque**.

Le backend est choisi automatiquement selon les variables d'environnement :

| Variables présentes | Backend utilisé |
|---|---|
| *(aucune)* | Disque local `auth_info_baileys/` |
| `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | **Upstash Redis** |
| `SUPABASE_URL` + `SUPABASE_KEY` | **Supabase** |

`SESSION_ID` (optionnel, défaut `j4y3`) isole plusieurs bots sur le même store.

Aucune dépendance npm ajoutée : tout passe par `fetch` natif.

---

## Option A — Upstash Redis (recommandé pour Render)

1. Crée une base gratuite sur https://upstash.com → **Redis** → **Create Database**.
2. Dans l'onglet **REST API**, copie `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`.
3. Mets-les dans les variables d'environnement Render.

**Quota gratuit** : ~10 000 commandes/jour. Pour rester large, pense à passer
`syncFullHistory: false` dans `src/connection.js` (évite d'écrire des milliers
de clés d'historique dans Redis au premier login).

## Option B — Supabase

1. Dans ton projet Supabase → **SQL Editor**, exécute :

   ```sql
   create table if not exists whatsapp_auth (
     session text not null,
     k       text not null,
     v       text,
     primary key (session, k)
   );
   alter table whatsapp_auth enable row level security;
   create policy "service_role_all" on whatsapp_auth
     for all to service_role using (true) with check (true);
   ```

2. **Settings → API** : `SUPABASE_URL` = Project URL, `SUPABASE_KEY` = clé
   **`service_role`** (côté serveur uniquement — jamais la clé `anon`).

---

## Déconnexion (loggedOut)

Si WhatsApp invalide la session (déconnexion depuis le téléphone), le bot
**efface automatiquement** la session (dossier local OU store distant) puis
s'arrête. Au redémarrage, un **nouveau QR** s'affiche dans les logs.
