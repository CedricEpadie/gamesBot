# 🎮 Bot de jeux WhatsApp : Loup-Garou + L'Imposteur

Un seul bot, **une seule connexion WhatsApp**, plusieurs jeux de groupe. Les jeux sont des modules branchés sur un noyau commun qui gère la connexion, la cadence d'envoi anti-bannissement, les quotas d'opérations de groupe, l'aiguillage des commandes et le classement général.

| Jeu | Commande | En bref |
|---|---|---|
| 🐺 **Loup-Garou** | `/loup` | 6 à 20 joueurs, nuits et jours, rôles spéciaux, groupe secret des loups, groupe des morts, XP, saisons, paris |
| 🕵️ **L'Imposteur** | `/imposteur` | Un mot secret pour tous sauf l'imposteur : indices, débat, vote, manches, XP, saisons, paris |

## Commandes
Tout se tape **sous le nom du jeu** : `/loup join`, `/imposteur top`… (plus de raccourcis comme `/top` ou `/join`).

| Commande commune | Effet |
|---|---|
| `/jeux` | menu des jeux ; `/jeux etat` (admins) : connexion, groupes, parties, quotas |
| `/classement` | classement **général** du groupe cette semaine, tous jeux additionnés ; `/classement global` : depuis le début |
| `/loup aide` · `/imposteur aide` | liste des commandes du jeu |

Chaque jeu garde **ses propres** statistiques, XP, niveaux, saisons et classements (`/loup top`, `/imposteur top`, `/imposteur stats`…). `/classement` ne fait que les additionner (victoires et parties).
**Un seul jeu à la fois par groupe** : ouvrir un jeu pendant que l'autre tourne est refusé ; consulter (`top`, `stats`, `aide`…) reste possible.

## Démarrer
```bash
cp .env.example .env     # puis édite : ADMIN_NUMBERS, MAX_GROUPS…
docker compose build && docker compose run --rm bot   # QR code, puis Ctrl+C
docker compose up -d
```
Détails (session des anciens bots, CI/CD GitHub, sauvegardes, alertes) : **docs/DEPLOIEMENT.md**.
Sans Docker : Node ≥ 22.13, `npm ci`, `npm start`.

## Limiter le risque de bannissement
Voir **docs/ANTIBAN.md**. En brefff : file d'envoi unique et espacée, pause automatique sur limite WhatsApp, cache de groupes, plafond `MAX_GROUPS`, reconnexion calme, un seul jeu par groupe, et des **quotas stricts** sur les opérations de groupe du Loup-Garou (une seule partie à la fois avec groupes secrets, 6 groupes créés par jour, 60 opérations par heure, 2,5 à 5 s entre deux opérations). Les parties qui n'ont pas droit aux groupes secrets se jouent en « mode léger » (cartes privées).

## Réglages
`.env.example` (essentiel), `docs/reglages-loup.env` et `docs/reglages-imposteur.env` (listes complètes). Un réglage vaut pour tous les jeux, sauf s'il est préfixé : `LOUP_ROLE_SELF_DESTRUCT=45`, `IMPOSTEUR_ROLE_DELIVERY=text`. `GAMES=loup` n'active qu'un jeu.

## Structure
```
index.js, src/main.js         démarrage
src/core/                     noyau commun
  whatsapp/                   connexion, file d'envoi + quotas (outbound), façade du socket, cache de groupes, session
  router.js, commands.js      aiguillage des messages, /jeux, /classement
  registry.js, slots.js       registre des jeux, emplacements limités (groupes secrets)
  admission.js, general.js    plafond de groupes, classement général
  heartbeat.js, alerts.js …   santé Docker, alertes aux admins, maintenance
src/games/loup/               jeu Loup-Garou (ex-wolfBot)
src/games/imposteur/          jeu L'Imposteur (ex-imposteurBot)
fonts/, assets/, packs/       polices, images, packs de mots (communs)
test/core, test/loup, test/imposteur
```
Ajouter un jeu : **docs/AJOUTER-UN-JEU.md**.

## Tests
```bash
npm ci
npm run lint
npm test            # test:core + test:loup + test:imposteur
npm run smoke       # rendu RÉEL des images des deux jeux (sharp + polices)
```

## Ce qui a changé par rapport aux deux bots d'origine
- **Commandes** : plus de raccourcis (`/top`, `/stats`, `/join`, `/go`, `/vote`, `/stop`…) : tout sous `/loup …` ou `/imposteur …`.
- **Un seul jeu par groupe** (`ONE_GAME_PER_GROUP=false` pour désactiver).
- **Données** : on repart de zéro (aucun import). Bases : `loup.db` (ex-`wolfbot.db`), `imposteur.db`, `core.db` (groupes servis), dans `DATA_DIR`.
- **Envois du Loup-Garou** : désormais espacés par la file commune (les rafales de messages d'une nuit sont étalées sur quelques secondes de plus).
- **Reconnexion** : délai croissant (celle du Loup-Garou était de 3 s fixes).
- **Groupes secrets** : limités par `MAX_SECRET_GAMES` et les quotas ; sinon « mode léger ».
- **Saisons** : même point de départ par défaut pour les deux jeux (`SEASON_ANCHOR=2026-11-30`).
- **Annonces de nouveautés de l'Imposteur** : désactivées par défaut (`IMPOSTEUR_ANNOUNCE_UPDATES=1` pour les réactiver).
- **Sessions** : une seule session WhatsApp pour tout.

Licences des polices et emojis : `DEJAVU-LICENSE.txt`, `NOTO-EMOJI-LICENSE.txt`, `fonts/LISEZ-MOI.txt`.
