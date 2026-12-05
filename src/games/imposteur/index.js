// 🕵️ Jeu « L’Imposteur » : descripteur branché sur le noyau (voir src/core/registry.js pour le contrat d’un jeu).
import { config } from './config.js'
import { onMessage } from './handler.js'
import { WORDS } from './commands/router.js'
import { getDb, closeDb } from './storage/db.js'
import { loadPacks, getPacks } from './content/packs.js'
import { startBackups } from './storage/backup.js'
import { startSeasons } from './game/seasons.js'
import { startUpdates } from './game/updates.js'
import { checkCardRendering } from './render/card.js'
import { getGame, allGames } from './game/store.js'
import { resumeGames, watchConnection, prepareShutdown } from './game/resume.js'
import { overallRanking, weekRanking } from './storage/scores.js'
import { num } from '../../core/utils.js'


export default {
  id: 'imposteur',
  label: 'L’Imposteur',
  emoji: '🕵️',
  words: WORDS,

  hasGame: (chat) => !!getGame(chat),
  gamesCount: () => [...allGames()].length,
  onMessage,

  help: () => 'devine qui a un mot différent des autres (indices, débat, vote)',

  // Démarrage unique : base de données, mots, sauvegardes et tâches planifiées
  async start() {
    try {
      getDb()
    } catch (e) {
      console.error(`❌ Impossible d’ouvrir la base de données de l’Imposteur (${config.data.dbPath}) : ${e.message}`)
      process.exit(1)
    }
    loadPacks()
    startBackups()
    startSeasons()
    startUpdates()
    watchConnection()
    console.log(`📦 Imposteur : ${getPacks().length} pack(s) de mots : ${getPacks().map((p) => p.id).join(', ')}`)
    // Vérifie au démarrage que les cartes de rôle peuvent être générées
    if (config.roles.delivery !== 'text') {
      try {
        await checkCardRendering()
      } catch (e) {
        console.error(
          `❌ Impossible de générer les cartes de rôle de l’Imposteur (${e.message}).\n` +
            `   Installe les dépendances (npm ci), ou mets IMPOSTEUR_ROLE_DELIVERY=text dans .env (les rôles seront alors visibles par l’hébergeur du bot).`
        )
        process.exit(1)
      }
    }
  },

  // Première connexion du lancement : reprise des parties interrompues
  async onConnected({ first }) {
    if (!first) return
    const n = await resumeGames()
    if (n) console.log(`♻️ Imposteur : ${n} partie(s) reprise(s) après redémarrage`)
  },

  // Arrêt propre : les parties sont gelées (temps restant enregistré) et les groupes prévenus
  async shutdown() {
    try {
      const n = await prepareShutdown()
      if (n) console.log(`⏸️ Imposteur : ${n} partie(s) gelée(s) pour la mise à jour : elles reprendront au redémarrage`)
    } catch (e) {
      console.error('[imposteur] préparation de l’arrêt :', e.message)
    }
    try {
      closeDb()
    } catch {}
  },

  // Classement du groupe pour le classement général
  standings: (chat, { global = false } = {}) =>
    (global ? overallRanking(chat, 1000) : weekRanking(chat, undefined, 1000)).map((r) => ({ id: num(r.jid), name: r.name, games: r.games, wins: r.wins })),

}
