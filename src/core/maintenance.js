// Verrouillage du déploiement : avant de redémarrer le conteneur, le workflow lance `scripts/wait-idle.mjs` DANS le bot en marche.
// Ce script pose un verrou (ce fichier, rafraîchi toutes les 5 s) : tant qu'il est frais, le bot refuse d'ouvrir de nouvelles parties
// (message de maintenance) ; le script attend alors que les parties en cours se terminent (au plus 15 min), puis le déploiement continue.
// Si le script meurt, le verrou expire seul au bout de 3 min ; au démarrage du bot, il est effacé.
import fs from 'node:fs'
import path from 'node:path'
import { core } from '../config.js'

export const LOCK_TTL_MS = 3 * 60_000
const file = () => path.join(core.dataDir, '.maintenance')

export const writeLock = (now = Date.now()) => {
  fs.mkdirSync(core.dataDir, { recursive: true })
  fs.writeFileSync(file(), JSON.stringify({ ts: now }))
}
export const clearLock = () => fs.rmSync(file(), { force: true })

export const maintenanceActive = (now = Date.now()) => {
  try {
    const { ts } = JSON.parse(fs.readFileSync(file(), 'utf8'))
    return typeof ts === 'number' && now - ts < LOCK_TTL_MS
  } catch {
    return false
  }
}

// Combien de parties tournent d'après le battement de cœur ? { known, games } (known = false : battement périmé ou absent)
export const idleStatus = (hb, now = Date.now(), maxAgeMs = 90_000) => {
  if (!hb || typeof hb.ts !== 'number' || now - hb.ts > maxAgeMs || typeof hb.games !== 'number') return { known: false, games: null }
  return { known: true, games: hb.games }
}

export const MAINTENANCE_TEXT = '🔧 Une mise à jour du bot est sur le point de démarrer : les nouvelles parties reprennent dans quelques minutes. Réessaie bientôt !'
