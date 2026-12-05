// Reprise des parties : après un redémarrage (mise à jour, plantage) et après une coupure de la connexion WhatsApp.
//
// L'état est sauvegardé à chaque changement de phase (voir lifecycle.phaseTimer). Trois situations :
//   • arrêt propre (docker stop, déploiement) : le bot gèle les parties, enregistre le temps restant de chaque phase et prévient les groupes ;
//     au redémarrage, chacun retrouve exactement son temps (« je reviens de maintenance, on reprend au tour 2 ») ;
//   • plantage : pas de temps enregistré ; on estime l'heure de l'arrêt avec le dernier battement de cœur (≤ 30 s d'écart) ;
//   • coupure WhatsApp de plus de PAUSE_AFTER_S secondes : les minuteries se figent, personne n'est éjecté à cause d'une panne,
//     et tout repart à la reconnexion avec le temps restant.
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'
import { loadGameStates, deleteGameState } from '../storage/games.js'
import { deserializeGame, persistGame } from './persistence.js'
import { putGame, allGames } from './store.js'
import { setFrozen, isFrozen, stopTimers, secondsLeft } from './lifecycle.js'
import { jidsOf, alivePlayers } from './players.js'
import { armLobby } from './phases/lobby.js'
import { armReady } from './phases/distribution.js'
import { askTurn } from './phases/clues.js'
import { armDiscuss } from './phases/discussion.js'
import { armVote } from './phases/vote.js'
import { armGuess } from './phases/verdict.js'
import { onConnectionChange, previousBeatTs } from '../core/heartbeat.js'
import { tag } from '../core/utils.js'

const { clueRounds } = config.game

// Temps minimal rendu à la reprise, par phase (après un plantage ou si le temps enregistré est très court)
const MIN = { lobby: 15, ready: 10, clues: 8, discuss: 8, vote: 15, guess: 15 }

const REARM = {
  lobby: (g, s) => armLobby(g, s),
  ready: (g, s) => armReady(g, s),
  clues: (g, s) => askTurn(g.key, { left: s, resumed: true }),
  discuss: (g, s) => armDiscuss(g, s),
  vote: (g, s) => armVote(g, s),
  guess: (g, s) => armGuess(g, s),
}

// « Où en est la partie » en une phrase (messages de reprise)
export const whereText = (g) => {
  const nb = alivePlayers(g).length
  switch (g.phase) {
    case 'lobby':
      return `le salon de départ rouvre (${g.players.length} joueur${g.players.length > 1 ? 's' : ''})`
    case 'ready':
      return 'les rôles sont distribués, les indices vont commencer'
    case 'clues': {
      const per = Math.max(1, g.order?.length || nb)
      const round = Math.floor(g.turnIdx / per) + 1
      return `on reprend au *tour ${Math.min(round, clueRounds)}/${clueRounds}*`
    }
    case 'discuss':
      return 'le débat continue'
    case 'vote':
      return `le vote continue (${g.votes?.size || 0}/${nb} votes)`
    case 'guess':
      return `dernière chance pour ${g.guesser ? tag(g.guesser.jid) : 'l’imposteur'}`
    default:
      return 'la partie continue'
  }
}

// Secondes à rendre : temps gelé si on l'a, sinon estimation depuis l'échéance et le dernier battement de cœur
const secondsToGive = (g) => {
  const min = MIN[g.phase] || 8
  if (g.pausedLeft != null) return Math.max(5, g.pausedLeft)
  const total = g.phaseTotal || min
  if (!g.deadline) return Math.max(min, Math.ceil(total / 2))
  // Sans dernier battement connu, on compte à partir de maintenant ; sinon, à partir de l'heure estimée du plantage
  const from = Math.min(previousBeatTs() || Date.now(), Date.now())
  return Math.min(total, Math.max(min, Math.ceil((g.deadline - from) / 1000)))
}

// Relance la minuterie d'une partie ; retourne les secondes rendues (ou null si la phase n'a pas de minuterie à relancer)
const rearm = (g, seconds) => {
  const fn = REARM[g.phase]
  if (!fn) return null
  const s = seconds ?? secondsToGive(g)
  g.pausedLeft = null
  g.pauseReason = null
  fn(g, s)
  return s
}

// ── Démarrage : reprise des parties sauvegardées. Retourne le nombre de parties reprises ───────────────────────
export const resumeGames = async () => {
  let resumed = 0
  let states = []
  try {
    states = loadGameStates()
  } catch (e) {
    console.error('[imposteur] lecture des parties sauvegardées impossible :', e.message)
  }
  const maxAge = config.data.resumeMaxAgeMinutes * 60 * 1000
  for (const { key, state, updated } of states) {
    if (!REARM[state.phase] || Date.now() - updated > maxAge) {
      deleteGameState(key) // trop ancienne ou phase non reprenable
      continue
    }
    try {
      const g = deserializeGame(state)
      const planned = g.pauseReason === 'maintenance' // arrêt propre : le bot avait prévenu le groupe
      putGame(g)
      const where = whereText(g)
      const s = rearm(g)
      await say(
        key,
        planned
          ? `🔧 *Je reviens de maintenance* : la partie reprend — ${where}. ⏱️ Chacun retrouve son temps (${s} s pour la phase en cours).`
          : `♻️ Le bot a redémarré : la partie reprend — ${where}. ⏱️ ${s} s pour la phase en cours.`,
        jidsOf(g)
      )
      resumed++
    } catch (e) {
      console.error(`[imposteur] reprise impossible (${key}) :`, e.message)
      deleteGameState(key)
    }
  }
  return resumed
}

// ── Gel / dégel (coupure WhatsApp, arrêt propre) ────────────────────────────────────────────────────────────────
// Fige toutes les parties : le temps restant de chaque phase est mis de côté et enregistré.
export const freezeGames = (reason = 'connexion') => {
  setFrozen(true)
  const frozen = []
  for (const g of allGames()) {
    const left = secondsLeft(g)
    if (left != null) g.pausedLeft = left
    g.pauseReason = reason
    stopTimers(g)
    persistGame(g)
    frozen.push(g)
  }
  return frozen
}

// Reprise après une coupure : chaque partie récupère son temps restant. Retourne le nombre de parties relancées.
export const thawGames = async () => {
  if (!isFrozen()) return 0
  setFrozen(false)
  let n = 0
  for (const g of [...allGames()]) {
    if (g.pausedLeft == null) {
      g.pauseReason = null
      continue // aucune minuterie à rendre (étape en cours d'annonce : elle se poursuit seule)
    }
    const where = whereText(g)
    const s = rearm(g, Math.max(5, g.pausedLeft))
    if (s == null) continue
    n++
    await say(g.key, `🔌 *Connexion rétablie* : la partie reprend — ${where}. ⏱️ Le temps de la pause ne compte pas : ${s} s.`, jidsOf(g)).catch(() => {})
  }
  return n
}

// Arrêt propre (SIGTERM : docker stop, déploiement). Retourne quand les groupes ont été prévenus (ou après `waitMs`).
export const prepareShutdown = async (waitMs = 8000) => {
  const games = freezeGames('maintenance')
  if (!games.length) return 0
  const notices = games.map((g) =>
    say(g.key, `🔧 *Mise à jour du bot* : je redémarre dans un instant. La partie est sauvegardée et reprend juste après — ⏸️ personne ne perd son temps !`, jidsOf(g)).catch(() => {})
  )
  await Promise.race([Promise.all(notices), new Promise((r) => setTimeout(r, waitMs))])
  return games.length
}

// Coupure de connexion : si elle dure plus de PAUSE_AFTER_S s, on fige les parties ; au retour, on les relance.
let downTimer = null
export const watchConnection = () =>
  onConnectionChange((up) => {
    clearTimeout(downTimer)
    if (up) {
      thawGames().catch((e) => console.error('[imposteur] reprise après coupure :', e.message))
      return
    }
    downTimer = setTimeout(() => {
      const n = freezeGames('connexion').length
      if (n) console.warn(`⏸️ Connexion WhatsApp coupée : ${n} partie(s) en pause`)
    }, config.pause.afterSeconds * 1000)
    downTimer.unref?.()
  })
