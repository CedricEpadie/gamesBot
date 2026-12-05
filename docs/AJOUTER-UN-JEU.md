# Ajouter un jeu au bot

Un jeu est un dossier `src/games/<id>/` avec un fichier `index.js` qui exporte un **descripteur**. Le noyau (`src/core/`) fournit tout le reste : connexion, file d'envoi anti-bannissement, quotas de groupes, plafond de groupes, aiguillage des commandes, battement de cœur, alertes, classement général.

## 1. Le descripteur (`src/games/<id>/index.js`)

```js
export default {
  id: 'devine',              // identifiant technique (sert aussi de préfixe d'environnement : DEVINE_…)
  label: 'Devine le mot',    // nom affiché
  emoji: '🔤',
  words: ['devine', 'dm'],   // « /devine … » et « /dm … » arrivent dans onMessage

  hasGame: (chat) => /* une partie (salle d'attente comprise) existe dans ce chat ? */,
  gamesCount: () => /* nombre de parties en cours */,
  ownsChat: (chat) => false, // seulement si le jeu crée ses propres groupes (ni plafond, ni liste blanche pour eux)
  help: () => 'une phrase de présentation pour /jeux',

  async start() {},                    // une fois : base de données, tâches planifiées
  async onConnected({ first }) {},     // à chaque (re)connexion ; first = premier du lancement (reprise des parties)
  async shutdown() {},                 // arrêt propre (docker stop)

  // m = message Baileys brut ; ctx = { chat, isGroup, text, mentioned, command }
  // command = true : le message commence par /<un de tes mots>. Retourne true si tu l'as pris en charge.
  async onMessage(m, ctx) {},

  // Classement du groupe pour /classement : [{ id (chiffres du numéro), name, games, wins }]
  standings: (chat, { global }) => [],
}
```

## 2. L'inscrire
Dans `src/games/index.js` : `devine: () => import('./devine/index.js'),`. Il est alors activé par défaut ; `GAMES=loup,imposteur,devine` choisit ceux qui tournent.

## 3. Règles à respecter (elles protègent le numéro)
- **Envoyer uniquement via le noyau** : `say`, `sayImage`, `editMsg` (`src/core/messenger.js`) ou la façade `sock` (`src/core/whatsapp/socket.js`). Jamais `getSocket().sendMessage` sans `paced()`.
- **Opérations de groupe** (créer, ajouter, retirer, lien, quitter) : uniquement via `sock` ; elles sont soumises aux quotas. Attends-toi à une `GroupQuotaError` et prévois un repli (le Loup-Garou joue alors en « mode léger »). Pour limiter les parties qui ont le droit à une ressource coûteuse, utilise `acquireSlot` / `releaseSlot` (`src/core/slots.js`).
- **Ouvrir une partie** : appelle d'abord `canStartGame(chat, '<id>', say)` (`src/core/registry.js`) : il gère la maintenance et « un seul jeu par groupe ».
- **Tout se tape sous le nom du jeu** : `/devine join`, pas `/join`.
- **Réglages** : `scopedEnv('DEVINE')` (`src/env.js`) lit `DEVINE_X`, puis `X`. Les réglages communs (préfixe, dossier de données, admins) viennent de `core` (`src/config.js`).
- **Base de données** : un fichier à toi dans `core.dataDir` (par ex. `devine.db`), ouvert dans `start()`.
- **Tests** : `test/<id>/`, avec un script `test:<id>` dans `package.json`.
