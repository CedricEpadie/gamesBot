# Déploiement : Docker, CI/CD GitHub, alertes

Sommaire : 1. Docker · 2. Reprendre la session de tes anciens bots · 3. Mises à jour · 4. Sauvegardes · 5. CI · 6. CD · 7. Alertes · 8. Dépannage

## 1. Docker sur le serveur (Ubuntu/Debian)
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # puis déconnecte-toi et reconnecte-toi
docker compose version
```
Première installation :
```bash
cd ~/gamesBot
cp .env.example .env && nano .env   # PREFIX, ADMIN_NUMBERS, MAX_GROUPS (5 pour commencer), STATE_KEY (openssl rand -hex 32)
docker compose build
docker compose run --rm bot         # 1re connexion : QR code (ou PAIRING_NUMBER pour un code), puis Ctrl+C
docker compose up -d && docker compose logs -f
docker compose ps                   # « healthy » après ~1,5 min
```
**STATE_KEY** : garde-la aussi ailleurs ; sans elle, l'état chiffré des parties d'Imposteur en cours ne se relit pas.

## 2. Reprendre la session de tes anciens bots (sans nouveau QR)
Tes deux anciens bots sont sur le même compte WhatsApp. Le bot fusionné n'a besoin que d'**une** session. Les anciennes **données** (scores, XP) ne sont pas reprises : on repart de zéro, comme décidé.

1. **Arrête les deux anciens bots** (une seule session WhatsApp à la fois !).
2. Choisis le dossier `auth/` de l'un des deux (peu importe lequel) et copie-le dans le volume du nouveau bot :
```bash
cd ~/gamesBot
docker compose run --rm --no-deps --user root \
  -v "/chemin/vers/ancien-bot/auth:/old/auth:ro" bot \
  sh -c 'cp -a /old/auth/. /data/auth/ && chown -R node:node /data'
docker compose up -d && docker compose logs -f
```
3. Dans WhatsApp du téléphone : **Appareils connectés** → supprime l'appareil de l'**autre** ancien bot (sa session ne sert plus à rien et reste un « second appareil » inutile).
4. Garde les anciens dossiers `data/` de côté quelques semaines (sauvegarde), puis supprime-les.

Si tu préfères repartir proprement : ne copie rien, scanne un nouveau QR au §1.

## 3. Mises à jour
Manuelle : `git pull && docker compose up -d --build` (ou laisse le CD, §6). Les données (session, scores, sauvegardes) vivent dans le volume `gamesbot-data` et survivent.
Au redémarrage, les parties en cours sont reprises : l'Imposteur gèle le temps restant, le Loup-Garou reprend la phase depuis son début.

## 4. Sauvegardes
Sauvegarde automatique quotidienne de la base de l'Imposteur (7 conservées) dans `/data/db/backups`. Le Loup-Garou garde sa base `loup.db` dans le même volume.
```bash
docker compose exec bot ls /data/db/backups
docker run --rm -v gamesbot-data:/data -v "$PWD":/out debian tar czf /out/gamesbot-data.tgz -C /data .   # copie complète du volume (session + bases)
docker compose stop && docker compose run --rm bot node scripts/restore.js                              # restauration de la base de l'Imposteur
```
Copie régulièrement l'archive **hors du serveur** : si le disque meurt, les sauvegardes locales partent avec.

## 5. CI : vérifications automatiques (workflow `deploy`, jobs `tests` et `docker`)
1. Crée un dépôt GitHub **privé** (sans README). `.env`, `auth/`, `data/` sont ignorés : ne les ajoute jamais.
2. Pousse le code :
   ```bash
   cd ~/gamesBot
   git init && git add . && git status     # vérifie : ni .env, ni auth/, ni data/
   git commit -m "Bot de jeux" && git branch -M master
   git remote add origin git@github.com:TON-COMPTE/gamesBot.git && git push -u origin master
   ```
3. Onglet **Actions** : job *Tests* (lint, 3 suites de tests, rendu réel des images des deux jeux, audit), puis job *Image Docker*.
4. Protège `master` : Settings → Branches → « Require status checks to pass » → `Tests (Node 22)` et `Image Docker`.
5. Image publiée (facultatif) : `git tag v1.0.0 && git push --tags` → `ghcr.io/<compte>/<dépôt>`.

## 6. CD : déploiement automatique
Quand *tests* et *docker* sont verts sur `master`, le job *Mise à jour du serveur* se connecte en SSH, fait `git reset --hard origin/master`, `docker compose up -d --build`, puis attend que le conteneur `gamesbot` soit **healthy** (sinon l'échec est signalé).

**a) Relier le dossier du serveur au dépôt** (une fois ; `.env` et le volume ne sont pas touchés) :
```bash
cd ~/gamesBot
ssh-keygen -t ed25519 -f ~/.ssh/deploy_github -N ""
cat ~/.ssh/deploy_github.pub     # → GitHub : dépôt → Settings → Deploy keys → Add (lecture seule)
printf 'Host github.com\n  IdentityFile ~/.ssh/deploy_github\n' >> ~/.ssh/config
git init && git remote add origin git@github.com:TON-COMPTE/gamesBot.git
git fetch origin master && git reset --hard origin/master
```
**b) Clé SSH pour GitHub Actions** (sur ton PC) : `ssh-keygen -t ed25519 -f gamesbot_deploy -N "" -C github-actions` puis `ssh-copy-id -i gamesbot_deploy.pub UTILISATEUR@IP_DU_SERVEUR`.
**c) Secrets** (GitHub → Settings → Secrets and variables → Actions) : `SSH_HOST`, `SSH_USER`, `SSH_KEY` (clé **privée** complète), `SSH_PORT` (si ≠ 22), et recommandé `SSH_FINGERPRINT`. Variable facultative `DEPLOY_DIR` si le bot n'est pas dans `~/gamesBot`. Supprime ensuite `gamesbot_deploy` de ton PC.
**d) Test** : un petit commit sur `master` → Actions enchaîne tests, image et mise à jour. Sur le serveur : `docker compose ps`.

Un déploiement redémarre le bot (les parties en cours sont reprises) : évite de pousser en pleine soirée de jeu. Retour arrière : `git revert <commit>` puis push.
Dependabot (`.github/dependabot.yml`) propose chaque lundi les mises à jour de dépendances ; **Baileys reste figé** (à monter à la main, avec test).

## 7. Alertes quand le bot tombe
**Par WhatsApp** (`ADMIN_NUMBERS` dans `.env`) : au démarrage (confirme chaque déploiement), au retour après une coupure d'au moins 10 min, si la session a été invalidée puis reliée, si la sauvegarde échoue, si WhatsApp signale une limite d'envoi, si un quota de groupes est atteint, si le plafond `MAX_GROUPS` refuse un groupe. Un bot déconnecté ne peut pas écrire : ces alertes partent à la reconnexion.
**Surveillance externe** (prévient même si le serveur est éteint) : moniteur *Push* (Uptime Kuma, intervalle 120 s) ou healthchecks.io, puis `HEALTHCHECK_URL=https://…` dans `.env` et `docker compose up -d`. Le bot appelle l'adresse chaque minute tant qu'il est connecté.
**En direct** : `/jeux etat` (admins) affiche connexion, groupes servis, parties, groupes secrets et quotas consommés.

## 8. Dépannage
- `docker compose ps` → **unhealthy** : `docker compose logs --tail 50` ; la sonde échoue si le bot est bloqué ou déconnecté depuis plus de 12 min.
- Session invalidée (401) : une copie de `auth/` est gardée ; relie avec `docker compose run --rm bot` (QR).
- Rendu des images : `docker compose run --rm bot node scripts/smoke.js`.
- Un seul jeu au démarrage : `GAMES=imposteur` (ou `loup`) dans `.env`.
- « Permission denied (publickey) » au déploiement : la clé du §6b n'est pas dans `~/.ssh/authorized_keys` du serveur, ou `SSH_KEY` est incomplet.
- Les parties de Loup-Garou n'ont pas de groupes secrets : c'est le « mode léger » (une partie a déjà l'emplacement, ou un quota est atteint) : voir `docs/ANTIBAN.md`.
