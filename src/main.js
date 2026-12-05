// 🎮 BOT DE JEUX WHATSAPP — point d’entrée : démarre les jeux puis la connexion WhatsApp (une seule pour tous les jeux).
import './core/fonts.js' // doit venir AVANT « sharp » (importé par les jeux)
import { core } from './config.js'
import { registerGame, allGames, totalGames } from './core/registry.js'
import { enabledGameIds, GAME_LOADERS } from './games/index.js'
import { setGamesCounter, startHeartbeat, setConnected } from './core/heartbeat.js'
import { clearLock } from './core/maintenance.js'
import { closeCoreDb } from './core/db.js'
import { startConnection } from './core/whatsapp/connection.js'

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`❌ Node.js 22.13 ou plus récent est nécessaire (version actuelle : ${process.versions.node}).`)
  process.exit(1)
}

// Arrêt demandé (docker stop, déploiement…) : chaque jeu se met en sécurité (parties gelées ou sauvegardées), puis on quitte
let stopping = false
const shutdown = async (signal) => {
  if (stopping) return
  stopping = true
  console.log(`${signal} reçu : arrêt du bot (les parties en cours seront reprises au redémarrage).`)
  const timer = setTimeout(() => process.exit(0), 15_000) // garde-fou
  timer.unref?.()
  for (const g of allGames()) await Promise.resolve(g.shutdown?.()).catch((e) => console.error(`[bot] arrêt de ${g.id} :`, e.message))
  setConnected(false)
  closeCoreDb()
  process.exit(0)
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => shutdown(signal))

process.on('unhandledRejection', (e) => console.error('unhandledRejection :', e))
process.on('uncaughtException', (e) => console.error('uncaughtException :', e))

clearLock() // un verrou de maintenance laissé par un déploiement précédent ne doit pas bloquer les parties

const ids = enabledGameIds()
if (!ids.length) {
  console.error(`❌ Aucun jeu activé : GAMES doit contenir au moins un de : ${Object.keys(GAME_LOADERS).join(', ')}`)
  process.exit(1)
}
for (const id of ids) registerGame((await GAME_LOADERS[id]()).default)
setGamesCounter(totalGames)
for (const g of allGames()) await g.start?.()
console.log(`🎮 Jeux activés : ${allGames().map((g) => `${g.emoji} ${g.label}`).join(' • ')} • préfixe : ${core.prefix}`)

startHeartbeat() // signal de vie pour le HEALTHCHECK Docker
startConnection().catch((e) => {
  console.error('Démarrage impossible :', e)
  process.exit(1)
})
