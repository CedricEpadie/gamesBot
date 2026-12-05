# Éviter le bannissement WhatsApp (bot de jeux v1.0)

> **À lire d'abord.** WhatsApp ne publie aucun seuil, et le bot utilise une connexion non officielle (Baileys).
> **Aucun réglage ne garantit l'absence de blocage.** Ce document réduit le risque ; il ne le supprime pas.
> Les chiffres sont des estimations prudentes, pas des limites officielles.

## Ce que la fusion change pour le risque

| Avant (deux bots) | Maintenant (un bot) |
|---|---|
| Deux processus, deux sessions sur le même numéro : elles se disputaient la connexion (déconnexions, « session remplacée ») | **Une seule connexion** pour tous les jeux |
| Le Loup-Garou envoyait directement, sans file, et se reconnectait toutes les 3 s | **Tous les envois des deux jeux** passent par la même file paced ; reconnexion à délai croissant |
| Le Loup-Garou créait des groupes, ajoutait et retirait des membres sans limite | **Quotas stricts** sur toutes ces opérations (voir plus bas) |
| Le cache des groupes n'existait que côté Imposteur | Cache partagé : un seul `groupMetadata` par groupe, invalidé à chaque changement de membres |
| Un banni = un seul jeu perdu | Un banni = les deux jeux perdus : **c'est le prix de la fusion**, d'où la prudence ci-dessous |

## Protections en place

| Protection | Détail |
|---|---|
| **File d'envoi unique** | Messages, éditions, suppressions, effacements : écart aléatoire de 0,3 à 0,7 s entre deux envois (tous groupes et tous jeux confondus), au moins 1 s vers un même chat. `SEND_GAP_MIN_MS`, `SEND_GAP_MAX_MS`, `SEND_CHAT_GAP_MS`. |
| **Pause automatique** | Réponse « rate-overlimit » / 429 : tous les envois s'arrêtent 30 s, puis 1 min, 2 min… (10 min au plus). Les admins sont prévenus. |
| **Façade protégée** | Le Loup-Garou n'a pas accès au vrai socket : ses appels passent par `src/core/whatsapp/socket.js`, qui impose la file et les quotas. Un futur jeu ne peut pas les contourner par erreur. |
| **Quotas de groupes** | Voir ci-dessous. |
| **Un seul jeu par groupe** | `ONE_GAME_PER_GROUP=true` : pas de deux jeux qui parlent en même temps dans un même groupe. |
| **Plafond de groupes** | `MAX_GROUPS` (15 par défaut). Au-delà : un seul message d'explication, alerte aux admins, puis silence. Un groupe quitté libère sa place. Les groupes secrets créés par le bot ne comptent pas. |
| **Cache et renvois** | Cache de métadonnées de groupe (30 min) ; derniers messages gardés pour répondre aux demandes de renvoi. |
| **Reconnexion calme** | Délai croissant (3 s, 6 s, 14 s, 25 s… jusqu'à 2 min ; 2 min sur erreur 405). Version de WhatsApp Web relue au plus toutes les 6 h. Jamais de boucle serrée. |
| **Doublons ignorés** | Un message reçu deux fois (reconnexion, resynchronisation) n'est traité qu'une fois. |
| **Déjà en place dans les jeux** | Pas de présence « en ligne » permanente, pas d'historique synchronisé, 2 à 4 s entre deux messages privés de rôles, simulation « en train d'écrire », cartes privées auto-supprimées, annonces groupe par groupe espacées. |

## Les groupes secrets du Loup-Garou : le plus risqué, donc le plus limité

Créer un groupe, y **ajouter** des gens qui n'ont pas le numéro du bot, les **retirer**, générer des liens d'invitation : ce sont des gestes que WhatsApp surveille beaucoup. Limites par défaut (`.env`) :

| Réglage | Défaut | Effet |
|---|---|---|
| `MAX_SECRET_GAMES` | **1** | Une seule partie à la fois a le droit d'avoir ses groupes secrets (groupe des loups + groupe des morts + Nécromancien). Les autres parties se jouent en **mode léger** : les loups votent par cartes privées, pas de groupe des morts, pas de Nécromancien. Le groupe est prévenu par un message. `0` = groupes secrets désactivés pour tout le bot. |
| `GROUP_CREATE_PER_DAY` | **6** | Groupes créés par 24 h glissantes. Au-delà, la création est refusée **avant** d'atteindre WhatsApp, et la partie continue sans groupe secret. |
| `GROUP_OPS_PER_HOUR` | **60** | Créations + ajouts + retraits + liens d'invitation + sorties, par heure glissante. Une partie complète avec groupe des morts en consomme de l’ordre de 30 à 40 (estimation). |
| `GROUP_OP_GAP_MIN_MS` / `MAX_MS` | **2500 / 5000** | Écart aléatoire entre deux opérations de groupe : jamais de rafale d'ajouts. |
| `WOLF_GROUP` | `keep` | `off` supprime le groupe des loups (cartes privées) ; `DEAD_GROUP=false` supprime le groupe des morts. |

Le **nettoyage** (dissoudre un groupe à la fin d'une partie) n'est jamais bloqué par les quotas, pour ne pas laisser un groupe orphelin ; il reste espacé.
Tape `/jeux etat` (admins) pour voir en direct : groupes servis, parties en cours, groupes secrets utilisés, créations et opérations déjà consommées.

**Si tu veux le risque minimal** : `MAX_SECRET_GAMES=0` (ou `WOLF_GROUP=off` et `DEAD_GROUP=false`). Le Loup-Garou reste complet, sauf le groupe des morts et le Nécromancien.

## Nombre de groupes

**Recommandation : 10 groupes au plus pour ce bot fusionné au départ, 15 en limite. Ne jamais dépasser 20.**

| Situation du numéro | `MAX_GROUPS` conseillé |
|---|---|
| Numéro neuf (moins de 2 à 3 semaines d'usage) | **5**, à augmenter de 2–3 par semaine |
| Numéro installé, groupes de gens qui se connaissent | **10**, puis 15 si tout est calme |
| Au-delà | Un **second numéro** avec sa propre installation (jamais deux instances sur la même session) |

Pourquoi : un seul numéro porte maintenant le trafic des deux jeux (≈ 120 messages par minute au maximum d'écoulement de la file, soit environ 4 grosses parties simultanées). Au-delà, les parties ralentissent au lieu de pousser WhatsApp (la console affiche « file d'envoi saturée »).

## Bonnes pratiques à appliquer toi-même (elles comptent plus que le code)

1. **Numéro dédié**, jamais ton numéro personnel. Photo, nom et statut renseignés.
2. **Échauffement** les 2–3 premières semaines : peu de groupes, parties courtes, pas de lancement sur tous les groupes le même jour.
3. **Faire enregistrer le numéro du bot** par les joueurs (message épinglé : « enregistrez ce numéro pour recevoir vos rôles »). Un privé d'un contact est bien moins suspect que celui d'un inconnu.
4. **Choisir les groupes** : seulement des gens qui veulent le bot. Un signalement fait plus de dégâts que tout le reste. Renseigne `ALLOWED_GROUPS`.
5. **Ne pas inviter le bot par lien** dans des groupes ouverts ou de plusieurs centaines de personnes.
6. **Une seule instance** par session WhatsApp : pas de `docker compose up` sur deux machines, pas de WhatsApp Web ouvert avec la même session.
7. **Ne pas relancer en boucle.** Si le bot refuse de se connecter (405, 403, 401), attends et lis le journal.
8. **Garder Baileys à jour** quand WhatsApp change son protocole.
9. **Si le compte est limité temporairement**, arrête le bot, n'insiste pas, laisse passer le délai indiqué.
10. **Laisser les groupes secrets en `MAX_SECRET_GAMES=1`** tant que le numéro n'a pas plusieurs semaines d'ancienneté.
