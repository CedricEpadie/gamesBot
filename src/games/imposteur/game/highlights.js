// Moment fort de la partie : à la fin, une ligne repère le fait marquant (jamais plus d'une).
//   • civil accusé à l'unanimité (tous les autres joueurs) à tort      • imposteur sans le moindre vote
//   • victoire volée sur le mot (dernière chance)   • vote décidé à une seule voix
import { tag, pick } from '../core/utils.js'
import { alivePlayers, isImposter } from './players.js'

const MIN_VOTES = 3 // en dessous, un « moment fort » de vote n'a pas de sens

// Photographie du dernier vote (appelée au dépouillement) : décompte par suspect, total de votes exprimés
export const voteStats = (g) => {
  const counts = new Map()
  for (const target of g.votes?.values() || []) counts.set(target, (counts.get(target) || 0) + 1)
  const ranking = [...counts.entries()].sort((a, b) => b[1] - a[1])
  return { cast: g.votes?.size || 0, alive: alivePlayers(g).length, ranking }
}

const UNANIMOUS = [
  (t) => `⭐ *Moment fort* : ${t} accusé à l’unanimité… et pourtant innocent ! Le groupe entier s’est trompé.`,
  (t) => `⭐ *Moment fort* : tout le monde a voté contre ${t}, et tout le monde avait tort. Aïe.`,
]
const NO_VOTE = [
  (who, many) => `⭐ *Moment fort* : ${who} ${many ? 'n’ont reçu' : 'n’a reçu'} *aucun vote* : ${many ? 'passés' : 'passé'} sous tous les radars !`,
  (who, many) => `⭐ *Moment fort* : zéro vote contre ${who}. ${many ? 'Invisibles' : 'Invisible'}, tout simplement.`,
]
const STOLEN = [
  (t) => `⭐ *Moment fort* : démasqué, ${t} a quand même volé la victoire en trouvant le mot !`,
  (t) => `⭐ *Moment fort* : à la dernière seconde, ${t} retrouve le mot et renverse la partie !`,
]
const ONE_VOICE = [
  (t, n) => `⭐ *Moment fort* : ${t} a été désigné à *une seule voix* près (${n}). Chaque vote comptait !`,
  (t, n) => `⭐ *Moment fort* : un vote de plus ou de moins et tout changeait pour ${t} (${n}).`,
]

// Retourne la ligne du moment fort, ou null. `winner` = 'civils' | 'imposteur'.
export const momentFort = (g, winner, viaGuess = false) => {
  const s = g.voteStats
  if (s && s.cast >= MIN_VOTES && s.ranking.length) {
    const [top, topCount] = s.ranking[0]
    if (!isImposter(g, top) && topCount === s.alive - 1 && winner === 'imposteur') return pick(UNANIMOUS)(tag(top.jid))
    const received = new Set(s.ranking.map(([p]) => p))
    const hidden = g.imposters.filter((p) => !received.has(p))
    if (hidden.length === g.imposters.length && winner === 'imposteur') {
      return pick(NO_VOTE)(hidden.map((p) => tag(p.jid)).join(', '), hidden.length > 1)
    }
  }
  if (viaGuess && winner === 'imposteur') return pick(STOLEN)(g.guesser ? tag(g.guesser.jid) : 'l’imposteur')
  if (s && s.cast >= MIN_VOTES + 1 && s.ranking.length > 1) {
    const [top, topCount] = s.ranking[0]
    const second = s.ranking[1][1]
    if (topCount - second === 1) return pick(ONE_VOICE)(tag(top.jid), `${topCount} contre ${second}`)
  }
  return null
}
