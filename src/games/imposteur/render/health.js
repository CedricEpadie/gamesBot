// Santé du moteur d'images. Si les rendus échouent à répétition, sont trop lents ou s'empilent, le bot bascule seul en « cartes texte »
// (chaque image a déjà son repli texte), prévient les admins, puis refait un essai de temps en temps et revient aux images quand tout va mieux.
import { config } from '../config.js'
import { alertNow } from '../core/alerts.js'

const WINDOW = 10 // derniers rendus observés
const state = { degraded: false, reason: '', since: 0, probeAt: 0, probing: false, recent: [], bad: 0, shed: 0 }

const limits = () => ({
  slowMs: config.render.slowMs,
  maxQueue: config.render.maxQueue,
  probeMs: config.render.probeMin * 60_000,
})

const enter = (reason, now) => {
  state.degraded = true
  state.reason = reason
  state.since = now
  state.probeAt = now + limits().probeMs
  state.probing = false
  state.recent = []
  state.bad = 0
  alertNow('render-degraded', `⚠️ *Moteur d’images en difficulté* (${reason}).\nLe bot passe automatiquement en *cartes texte* : les parties continuent normalement. Je réessaie les images toutes les ${config.render.probeMin} min et je te préviens au retour à la normale.`, { cooldownMin: 10, now }).catch(() => {})
}

const leave = (now) => {
  const mins = Math.max(1, Math.round((now - state.since) / 60_000))
  state.degraded = false
  state.reason = ''
  state.probing = false
  state.recent = []
  state.bad = 0
  alertNow('render-recovered', `✅ *Moteur d’images rétabli* après ${mins} min : les cartes en image reviennent.`, { cooldownMin: 0, now }).catch(() => {})
}

// Peut-on lancer un rendu ? Hors dégradé : oui, sauf si la file est trop longue (ce rendu-là passe en texte).
// En dégradé : non, sauf un essai de contrôle une fois le délai écoulé.
export const allow = ({ waiting = 0, now = Date.now() } = {}) => {
  if (state.degraded) {
    if (!state.probing && now >= state.probeAt) {
      state.probing = true
      return true
    }
    return false
  }
  if (waiting >= limits().maxQueue) {
    state.shed++
    if (state.shed >= 3) enter(`surcharge : ${waiting} images en attente`, now)
    return false
  }
  state.shed = 0
  return true
}

// Compte rendu d'un rendu terminé (ok, durée en ms)
export const report = (ok, ms, { now = Date.now(), error = '' } = {}) => {
  const bad = !ok || ms > limits().slowMs
  if (state.degraded) {
    if (!state.probing) return // un rendu lancé avant la bascule : sans effet
    state.probing = false
    if (bad) state.probeAt = now + limits().probeMs
    else leave(now)
    return
  }
  state.recent.push(bad)
  if (state.recent.length > WINDOW) state.recent.shift()
  state.bad = bad ? state.bad + 1 : 0
  const fails = state.recent.filter(Boolean).length
  const why = !ok ? `rendu en échec${error ? ` : ${String(error).slice(0, 80)}` : ''}` : `rendus trop lents (${Math.round(ms / 1000)} s)`
  if (state.bad >= 3) enter(`${state.bad} problèmes d’affilée, ${why}`, now)
  else if (state.recent.length >= 5 && fails / state.recent.length >= 0.5) enter(`${fails} problèmes sur ${state.recent.length} rendus, ${why}`, now)
}

export const isDegraded = () => state.degraded
export const healthState = () => ({ degraded: state.degraded, reason: state.reason, since: state.since })
export const _reset = () => {
  Object.assign(state, { degraded: false, reason: '', since: 0, probeAt: 0, probing: false, recent: [], bad: 0, shed: 0 })
}
