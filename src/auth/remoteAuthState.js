// -----------------------------------------------------------------------------
// remoteAuthState — adaptateur générique d'état d'authentification Baileys
// au-dessus d'un simple magasin clé→valeur (chaînes).
//
// Permet de persister la session WhatsApp hors du disque local (indispensable
// sur un hébergeur à disque éphémère type Render gratuit, qui efface le dossier
// auth_info_baileys à chaque redéploiement → sinon re-scan du QR à chaque fois).
//
// Le magasin (store) ne manipule QUE des chaînes. La (dé)sérialisation des
// Buffers de Baileys est faite ici via BufferJSON. Contrat du store :
//   get(key)        -> Promise<string|null>
//   set(key, str)   -> Promise<void>
//   del(key)        -> Promise<void>
//   clear()         -> Promise<void>   (efface toute la session)
// -----------------------------------------------------------------------------

import { initAuthCreds, BufferJSON, proto } from "@whiskeysockets/baileys";

const encode = (value) => JSON.stringify(value, BufferJSON.replacer);
const decode = (str) => (str ? JSON.parse(str, BufferJSON.reviver) : null);

/**
 * Construit { state, saveCreds, clear } compatible Baileys à partir d'un store.
 * @param {{get:Function,set:Function,del:Function,clear:Function}} store
 */
export async function makeRemoteAuthState(store) {
  const stored = decode(await store.get("creds"));
  const creds = stored || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = decode(await store.get(`${type}-${id}`));
              if (type === "app-state-sync-key" && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value ?? undefined;
            })
          );
          return data;
        },
        set: async (data) => {
          const tasks = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              tasks.push(
                value ? store.set(key, encode(value)) : store.del(key)
              );
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: async () => {
      await store.set("creds", encode(creds));
    },
    clear: async () => {
      await store.clear();
    },
  };
}
