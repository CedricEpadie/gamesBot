// Spécialités par pack de mots : où un joueur gagne le plus, où il galère. Les parties d'avant la v2.1 (pack inconnu) ne comptent pas.
import { getDb } from './db.js'
import { getPack } from '../content/packs.js'
import { plain } from '../render/kit.js'

export const MIN_PACK_GAMES = 3

// [{ pack, games, wins }] d'un joueur dans un groupe
export const packRecord = (groupJid, num) =>
  getDb()
    .prepare('SELECT pack, COUNT(*) AS games, SUM(won) AS wins FROM results WHERE group_jid = ? AND num = ? AND pack IS NOT NULL GROUP BY pack')
    .all(groupJid, num)
    .map((r) => ({ pack: r.pack, games: Number(r.games), wins: Number(r.wins) }))

// Nom d'un pack, avec ou sans son emoji (« Foot ⚽ » → « Foot »)
export const packName = (id, { emoji = true } = {}) => {
  const raw = getPack(id)?.name || id
  return emoji ? raw : plain(raw).trim()
}

// { best, worst } parmi les packs avec au moins MIN_PACK_GAMES parties.
// best : meilleur taux de victoire, à partir de 50 % ; worst : le plus bas, au moins 15 points sous le meilleur (ou sous 50 % si c'est le seul écart).
export const specialty = (rec) => {
  const ok = rec.filter((r) => r.games >= MIN_PACK_GAMES).map((r) => ({ ...r, rate: r.wins / r.games }))
  if (!ok.length) return { best: null, worst: null }
  ok.sort((a, b) => b.rate - a.rate || b.games - a.games)
  const top = ok[0]
  const best = top.rate >= 0.5 ? top : null
  const low = ok.at(-1)
  const worst = low !== top && (low.rate <= top.rate - 0.15 || (!best && low.rate < 0.5)) ? low : null
  return { best, worst }
}
export const specText = (r, label) => `${label} ${packName(r.pack)} : ${Math.round(r.rate * 100)} % (${r.wins}/${r.games})`

// Pack où l'écart de réussite entre deux joueurs est le plus grand (au moins MIN_PACK_GAMES parties chacun) : { pack, aRate, bRate } ou null
export const packDuel = (groupJid, a, b) => {
  const rb = new Map(packRecord(groupJid, b).map((r) => [r.pack, r]))
  let best = null
  for (const ra of packRecord(groupJid, a)) {
    const o = rb.get(ra.pack)
    if (!o || ra.games < MIN_PACK_GAMES || o.games < MIN_PACK_GAMES) continue
    const aRate = Math.round((100 * ra.wins) / ra.games)
    const bRate = Math.round((100 * o.wins) / o.games)
    const gap = Math.abs(aRate - bRate)
    if (gap > 0 && (!best || gap > best.gap || (gap === best.gap && ra.games + o.games > best.n))) best = { pack: ra.pack, aRate, bRate, gap, n: ra.games + o.games }
  }
  return best
}
