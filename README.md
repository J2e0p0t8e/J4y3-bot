# ⚡ J4y3-Bot - WhatsApp Bot (Baileys)

Bot WhatsApp hautement modulaire, rapide et sécurisé développé avec **Node.js** et la bibliothèque **`@whiskeysockets/baileys`**.

---

## 🌟 Fonctionnalités

- 📱 **Authentification QR Code** : Génération de QR code directement dans le terminal.
- 🔑 **Session Persistante** : Sauvegarde automatique de l'état d'authentification (`./auth_info_baileys`).
- 🔒 **Contrôle d'Accès DM (Whitelist & Mode Fantôme)** : Seul le propriétaire et les personnes autorisées via `!authorize` ou `/authorize` peuvent interagir avec le bot en privé (silence radio complet pour les inconnus).
- 🗑️ **Anti-Suppression de Messages (Anti-Delete / Snipe)** : Sauvegarde en mémoire de tous les messages entrants. Dès qu'un utilisateur supprime un message (*« Supprimer pour tout le monde »*), le bot l'intercepte, te l'envoie en DM et permet de l'afficher via `!deleted`.
- 🔄 **Reconnexion Automatique** : Gestion intelligente des déconnexions réseau.
- 🛡️ **Protection Anti-Spam Conditionnelle** : Surveille et verrouille automatiquement le groupe uniquement lorsque le bot est **Administrateur**.
- ⚙️ **Mode Open-Group Dynamique** : Activation / désactivation à la demande de fonctionnalités et commandes spécifiques par salon.

---

## 📜 Table des Commandes

| Commande | Alias | Description |
| :--- | :--- | :--- |
| `!ping` | - | Vérifie la réactivité du bot et affiche la latence en ms. |
| `!menu` | `!help`, `!aide` | Affiche le menu d'aide interactif et le statut du salon. |
| `!info` | `!system` | Affiche les détails du système (RAM, uptime, version Node.js). |
| `!authorize` | `!auth`, `/authorize`, `/autorize` | (Admin) Autorise un utilisateur à discuter avec le bot en privé. |
| `!unauthorize` | `!unauth`, `!deautoriser` | (Admin) Révoque l'autorisation DM d'un utilisateur. |
| `!authorize list` | `!authlist` | (Admin) Affiche la liste des personnes autorisées en DM. |
| `!deleted` | `!snipe`, `!antidelete`, `!del` | Affiche le dernier message supprimé dans la discussion. |
| `!deleted list` | `!del list` | Affiche l'historique des derniers messages supprimés du salon. |
| `!echo <texte>` | `!say` | Répète le texte fourni en argument. |
| `!open-group` | `!opengroup` | (Admins) Active le mode Open-Group et débloque les commandes spéciales. |
| `!close-group` | `!closegroup` | (Admins) Désactive le mode Open-Group et reverrouille les commandes spéciales. |
| `!lock` | `!fermer`, `!close` | (Admins) Verrouille la discussion du groupe. |
| `!unlock` | `!ouvrir`, `!open` | (Admins) Déverrouille la discussion du groupe. |
| `!ban` | `!expulser`, `!kick` | (Admins) Expulse un membre du groupe (`!ban @user` ou en réponse). |
| `!self <on\|off>` | `!selfrespond` | Active ou désactive le mode auto-réponse pour les tests. |

---

## 🚀 Démarrage Rapide

```bash
npm run dev
```
