// Rivalités et duos : à la fin d'une partie, le bot repère les paires de joueurs qui s'accusent toujours ou qui gagnent ensemble,
// et les met en scène avec humour. On n'annonce que le franchissement d'un palier (jamais deux fois le même), une seule fois par partie.
import { tag } from '../core/utils.js'
import { randInt } from '../core/random.js'
import { duelVotes, headToHead, votesCast } from '../storage/relations.js'

export const RIVALRY_STEPS = [3, 6, 10, 15, 25] // votes de chaque côté (le plus faible des deux)
export const OBSESSION_STEPS = [5, 10, 20] // votes à sens unique
export const DUO_STEPS = [5, 10, 20, 40] // parties côte à côte
export const DUO_MIN_RATE = 0.7

// Plus haut palier atteint par n (0 si aucun)
export const stepOf = (steps, n) => steps.filter((s) => n >= s).length

const pickOne = (list) => list[randInt(list.length)]

const RIVALRY = [
  (a, b, x, y) => `⚔️ *Rivalité !* ${a} a voté contre ${b} ${x} fois, et ${b} a rendu la pareille ${y} fois. Ces deux-là ne se feront jamais confiance !`,
  (a, b, x, y) => `🥊 Ça devient personnel : ${a} ➜ ${b} (${x} fois), ${b} ➜ ${a} (${y} fois). Les paris sont ouverts !`,
  (a, b, x, y) => `🔥 ${a} et ${b} s’accusent encore ! ${x} votes dans un sens, ${y} dans l’autre : une vraie série télé.`,
  (a, b, x, y) => `📺 *Saison ${x + y}* de « ${a} contre ${b} » : à chaque partie, le même vote ! Réconciliation ?`,
]
const OBSESSION = [
  (a, b, x) => `👀 ${a} ne lâche plus ${b} : ${x} votes contre lui ! Il vous a fait quoi ?`,
  (a, b, x) => `🔎 ${a} a encore voté ${b}… ${x} fois au total. C’est de l’acharnement !`,
  (a, b, x) => `🎯 ${b} est la cible préférée de ${a} (${x} votes). Un peu de pitié, peut-être ?`,
]
const DUO = [
  (a, b, w, n) => `🤝 *Duo complice !* ${a} et ${b} ont gagné ${w} parties sur ${n} côte à côte. On les sépare ?`,
  (a, b, w, n) => `💞 ${a} et ${b} : ${w} victoires sur ${n} parties ensemble. Ils s’entendent un peu trop bien…`,
  (a, b, w, n) => `🛡️ Quand ${a} et ${b} jouent dans la même équipe, ça gagne (${w}/${n}). Méfiance, les autres !`,
]

// Annonces d'après les parties de `players` (liste de { num, jid }) ; `gameId` = partie qui vient de se terminer.
// `won` = Set des numéros gagnants de cette partie. Retourne au plus une ligne.
export const relationNews = (groupJid, players, gameId, won = new Set()) => {
  const lines = []
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i]
      const b = players[j]
      const now = duelVotes(groupJid, a.num, b.num)
      const before = duelVotes(groupJid, a.num, b.num, gameId)
      // Rivalité : chacun a voté contre l'autre ; palier franchi par le plus faible des deux
      const m1 = Math.min(now.aToB, now.bToA)
      const m0 = Math.min(before.aToB, before.bToA)
      if (stepOf(RIVALRY_STEPS, m1) > stepOf(RIVALRY_STEPS, m0)) {
        const [x, y] = now.aToB >= now.bToA ? [now.aToB, now.bToA] : [now.bToA, now.aToB]
        const [first, second] = now.aToB >= now.bToA ? [a, b] : [b, a]
        lines.push({ rank: 3, text: pickOne(RIVALRY)(tag(first.jid), tag(second.jid), x, y) })
        continue
      }
      // Acharnement à sens unique : l'un vote souvent contre l'autre (au moins 40 % de ses votes) qui ne lui rend presque rien
      for (const [from, to, n, nb, back] of [[a, b, now.aToB, before.aToB, now.bToA], [b, a, now.bToA, before.bToA, now.aToB]]) {
        if (stepOf(OBSESSION_STEPS, n) > stepOf(OBSESSION_STEPS, nb) && back <= 1 && n / Math.max(1, votesCast(groupJid, from.num)) >= 0.4) {
          lines.push({ rank: 1, text: pickOne(OBSESSION)(tag(from.jid), tag(to.jid), n) })
        }
      }
      // Duo complice : ils viennent de gagner ensemble et gagnent souvent côte à côte
      if (won.has(a.num) && won.has(b.num)) {
        const h1 = headToHead(groupJid, a.num, b.num)
        const h0 = headToHead(groupJid, a.num, b.num, gameId)
        if (stepOf(DUO_STEPS, h1.sameTeam) > stepOf(DUO_STEPS, h0.sameTeam) && h1.sameTeamWins / h1.sameTeam >= DUO_MIN_RATE) {
          lines.push({ rank: 2, text: pickOne(DUO)(tag(a.jid), tag(b.jid), h1.sameTeamWins, h1.sameTeam) })
        }
      }
    }
  }
  lines.sort((x, y) => y.rank - x.rank)
  return lines.slice(0, 1).map((l) => l.text)
}

