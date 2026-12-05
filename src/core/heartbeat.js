// Battement de cœur : le bot écrit toutes les 30 s l’état de sa connexion dans <DATA_DIR>/.heartbeat.
// Le healthcheck Docker (scripts/healthcheck.js) le lit pour savoir si le bot est vivant et connecté.
import fs from 'node:fs'
import path from 'node:path'
import { core } from '../config.js'

const file = () => path.join(core.dataDir, '.heartbeat')
// Dernier battement du processus précédent (lu avant le premier battement de celui-ci) : sert à estimer l'heure d'un plantage
const readBeat = () => {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'))
  } catch {
    return null
  }
}
const previous = readBeat()
export const previousBeatTs = () => (typeof previous?.ts === 'number' ? previous.ts : null)

let connected = false
let gamesCount = () => 0
// Nombre de parties en cours (écrit dans le battement : le déploiement attend qu'il tombe à 0)
export const setGamesCounter = (fn) => {
  gamesCount = fn
}
const listeners = new Set()
export const onConnectionChange = (fn) => listeners.add(fn)
let since = Date.now() // depuis quand l’état « connecté / déconnecté » dure

const write = () => {
  try {
    fs.mkdirSync(core.dataDir, { recursive: true })
    fs.writeFileSync(file(), JSON.stringify({ ts: Date.now(), connected, since, games: gamesCount() }))
  } catch {
    /* le battement est un plus : jamais bloquant */
  }
}

export const isConnected = () => connected
// Depuis combien de ms le bot est déconnecté (0 s'il est connecté)
export const downForMs = (now = Date.now()) => (connected ? 0 : now - since)

export const setConnected = (value) => {
  const changed = value !== connected
  if (changed) since = Date.now()
  connected = value
  write()
  if (changed) for (const fn of listeners) fn(value)
}
// Met à jour le fichier tout de suite (début / fin de partie)
export const touchHeartbeat = () => write()

// Surveillance externe (facultatif) : HEALTHCHECK_URL = adresse « push » d'Uptime Kuma, Healthchecks.io, BetterStack…
// Le bot l'appelle toutes les minutes TANT QU'IL EST CONNECTÉ ; si les appels s'arrêtent (serveur éteint, bot planté ou
// déconnecté trop longtemps), le service externe t'envoie l'alerte (mail, Telegram…) — même si le serveur entier est tombé.
const ping = async () => {
  const url = process.env.HEALTHCHECK_URL
  if (!url || !connected) return
  try {
    await fetch(url, { signal: AbortSignal.timeout(10_000) })
  } catch {
    /* le service externe est injoignable : sans importance pour le bot */
  }
}

export const startHeartbeat = () => {
  write()
  const timer = setInterval(write, 30_000)
  const pinger = setInterval(ping, 60_000)
  timer.unref()
  pinger.unref()
  return timer
}

// Le bot est-il « en bonne santé » ? hb = contenu du fichier. Fonction pure (testée).
//  • fichier absent ou plus vieux que 2 min → le processus est bloqué ou arrêté ;
//  • déconnecté depuis plus de `maxDownMin` minutes → WhatsApp injoignable ou session à relier (la reconnexion automatique peut
//    attendre jusqu’à 10 min : on tolère donc 12 min par défaut).
export const healthStatus = (hb, now = Date.now(), { maxAgeSec = 120, maxDownMin = 12 } = {}) => {
  if (!hb || typeof hb.ts !== 'number') return { ok: false, reason: 'aucun battement de cœur (bot non démarré ?)' }
  if (now - hb.ts > maxAgeSec * 1000) return { ok: false, reason: `plus de battement depuis ${Math.round((now - hb.ts) / 1000)} s (bot bloqué ?)` }
  if (!hb.connected && now - hb.since > maxDownMin * 60_000) return { ok: false, reason: `déconnecté de WhatsApp depuis ${Math.round((now - hb.since) / 60_000)} min` }
  return { ok: true, reason: hb.connected ? 'connecté' : 'déconnecté (reconnexion en cours)' }
}
