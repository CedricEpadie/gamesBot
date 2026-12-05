// Registre des jeux. Un jeu est un objet :
//   id, label, emoji        identité (« loup », « Loup-Garou », « 🐺 »)
//   words[]                 mots qui déclenchent le jeu après le préfixe (« /loup », « /lg »…)
//   hasGame(chat)           une partie (salle d’attente comprise) existe dans ce chat
//   ownsChat(chat)          chat auxiliaire créé par le jeu (groupe des loups, groupe des morts) : ni liste blanche, ni plafond de groupes
//   gamesCount()            nombre de parties en cours (battement de cœur : le déploiement attend qu’il tombe à 0)
//   start()                 démarrage unique (base de données, tâches planifiées)
//   onConnected({ first })  à chaque (re)connexion à WhatsApp
//   shutdown()              arrêt propre
//   onMessage(m, ctx)       message reçu ; retourne true s’il l’a pris en charge. ctx = { chat, isGroup, text, mentioned, command }
//   standings(chat, { global })  classement du groupe pour le classement général : [{ id, name, games, wins }]
//   help()                  texte d’aide court pour /jeux
import { core } from '../config.js'
import { maintenanceActive, MAINTENANCE_TEXT } from './maintenance.js'

const games = new Map()

export const registerGame = (game) => {
  games.set(game.id, game)
  return game
}
export const allGames = () => [...games.values()]
export const getGame = (id) => games.get(id)
export const gameByWord = (word) => allGames().find((g) => g.words.includes(word))
export const activeGameIn = (chat) => allGames().find((g) => g.hasGame(chat))
export const isAuxChat = (chat) => allGames().some((g) => g.ownsChat?.(chat))
export const totalGames = () => allGames().reduce((n, g) => n + (g.gamesCount?.() || 0), 0)
export const _resetRegistry = () => games.clear()

// Peut-on ouvrir une partie de `gameId` dans ce groupe ? À appeler avant d’ouvrir une salle d’attente (ouverture, revanche).
// Répond au groupe et retourne false si non : mise à jour du bot en cours, ou une partie d’un AUTRE jeu occupe déjà le groupe.
export const canStartGame = async (chat, gameId, say) => {
  if (maintenanceActive()) {
    await say(chat, MAINTENANCE_TEXT)
    return false
  }
  if (!core.oneGamePerGroup) return true
  const other = allGames().find((g) => g.id !== gameId && g.hasGame(chat))
  if (!other) return true
  await say(chat, `${other.emoji} Une partie de *${other.label}* occupe déjà ce groupe. Termine-la (ou arrête-la avec *${core.prefix}${other.words[0]} stop*) avant d’en lancer une autre.`)
  return false
}
