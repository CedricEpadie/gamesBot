// Paris des spectateurs : sur l'identité de l'imposteur (kind 'imposteur') ou sur le camp gagnant (kind 'camp').
// Les gains ne touchent jamais les points des joueurs. Une série de bonnes devinettes d'affilée donne le titre « Œil de lynx ».
import { getDb } from './db.js'

// Enregistre les paris résolus d'une partie : bets = [{ num, jid, target, hit, kind }]
export const recordBets = (groupJid, gameId, bets, ts = Date.now()) => {
  if (!bets.length) return
  const db = getDb()
  const ins = db.prepare('INSERT INTO bets (group_jid, game_id, num, jid, target, hit, ts, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  db.exec('BEGIN')
  try {
    for (const b of bets) ins.run(groupJid, gameId, b.num, b.jid, b.target, b.hit ? 1 : 0, ts, b.kind || 'imposteur')
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Séries de bonnes devinettes par spectateur, sur tout l'historique du groupe : { current, best }
export const seerStreaks = (groupJid) => {
  const out = new Map()
  const rows = getDb().prepare('SELECT num, hit FROM bets WHERE group_jid = ? ORDER BY id').all(groupJid)
  for (const r of rows) {
    const s = out.get(r.num) || { current: 0, best: 0 }
    s.current = r.hit ? s.current + 1 : 0
    s.best = Math.max(s.best, s.current)
    out.set(r.num, s)
  }
  return out
}

// Titre « Œil de lynx » : 3, 5 ou 10 bonnes devinettes d'affilée (la meilleure série compte, elle ne se perd pas)
export const LYNX_TIERS = [
  { tier: 3, icon: '🥉' },
  { tier: 5, icon: '🥈' },
  { tier: 10, icon: '🥇' },
]
export const lynxTier = (best) => LYNX_TIERS.filter((t) => best >= t.tier).pop() || null

// Classement des voyants : plus de bonnes devinettes d'abord, puis meilleur taux, puis moins de paris. `since`/`until` bornent la période.
// Chaque ligne porte la série en cours et la meilleure série (toujours sur tout l'historique).
export const seerRanking = (groupJid, { since = 0, until = Infinity } = {}, limit = 10) => {
  const streaks = seerStreaks(groupJid)
  const rows = getDb()
    .prepare(
      `SELECT num, MAX(jid) AS jid, COUNT(*) AS bets, SUM(hit) AS hits FROM bets
       WHERE group_jid = ? AND ts >= ? AND ts < ? GROUP BY num`
    )
    .all(groupJid, since, until === Infinity ? Number.MAX_SAFE_INTEGER : until)
    .map((r) => {
      const st = streaks.get(r.num) || { current: 0, best: 0 }
      return { num: r.num, jid: r.jid, bets: Number(r.bets), hits: Number(r.hits), rate: Number(r.hits) / Number(r.bets), streak: st.current, best: st.best }
    })
  rows.sort((a, b) => b.hits - a.hits || b.rate - a.rate || a.bets - b.bets)
  return rows.slice(0, limit)
}
