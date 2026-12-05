// Cycle de vie d’une partie : minuteries de phase (avec rappels) et fin de partie.
import { isActive, removeGame } from './store.js'
import { persistGame, forgetGame } from './persistence.js'

// Mode « gel » : la connexion WhatsApp est coupée (ou le bot s'arrête pour une mise à jour). Les minuteries ne tournent plus :
// phaseTimer note seulement le temps de la phase (g.pausedLeft) et la reprise (game/resume.js) le rend intégralement.
let frozen = false
export const isFrozen = () => frozen
export const setFrozen = (value) => {
  frozen = !!value
}

// Secondes qu'il reste à la minuterie en cours (ou mise de côté par le gel) ; null si la partie n'a pas de minuterie
export const secondsLeft = (g, now = Date.now()) => {
  if (g.deadline) return Math.max(1, Math.ceil((g.deadline - now) / 1000))
  return g.pausedLeft ?? null
}

export const stopTimers = (g) => {
  clearTimeout(g.timer)
  for (const t of g.ticks || []) clearTimeout(t)
  g.ticks = []
  g.deadline = 0
}

// Lance la fin de phase dans `seconds` s ; `marks` = secondes restantes auxquelles `tick(m)` est appelé.
// Les rappels sont ignorés si la partie a été annulée ou a changé de phase entre-temps.
export const phaseTimer = (g, seconds, onEnd, { marks = [], tick } = {}) => {
  stopTimers(g)
  if (frozen) {
    g.phaseTotal = seconds
    g.pausedLeft = seconds // armée à la reprise
    persistGame(g)
    return
  }
  g.pausedLeft = null
  const phase = g.phase
  g.deadline = Date.now() + seconds * 1000
  g.phaseTotal = seconds // durée totale de l’étape (barre de /etat)
  persistGame(g) // point de sauvegarde : une partie interrompue reprend à cette phase
  for (const m of marks) {
    if (m >= seconds || !tick) continue
    g.ticks.push(
      setTimeout(() => {
        if (!isActive(g) || g.phase !== phase) return
        Promise.resolve().then(() => tick(m)).catch((e) => console.error('[imposteur]', e))
      }, (seconds - m) * 1000)
    )
  }
  g.timer = setTimeout(() => {
    Promise.resolve().then(onEnd).catch((e) => console.error('[imposteur]', e))
  }, seconds * 1000)
}

// Arrête les minuteries et retire la partie du registre
export const endGame = (g) => {
  stopTimers(g)
  removeGame(g.key)
  forgetGame(g.key)
}
