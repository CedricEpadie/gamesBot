// 📰 Éléments du résumé hebdomadaire : rivalité de la semaine, records battus, défis presque réussis.
import { getDb } from './db.js'
import { REMINDER_MAX_LEFT } from '../config.js'
import { weekStart } from '../periods.js'
import { weeklyTop } from './stats.js'
import { titleStats } from './insights.js'
import { titleProgress } from '../titles.js'

const who = (d, chat, num) => d.prepare('SELECT jid, name FROM players WHERE chat = ? AND num = ?').get(chat, num)

// Rivalité de la semaine : la paire qui s’est le plus accusée dans les deux sens (au moins 2 votes chacun) ; null sinon
export const rivalryOfWeek = (chat, window) => {
  const d = getDb()
  const votes = new Map()
  for (const r of d
    .prepare('SELECT voter, target, COUNT(*) AS n FROM vote_log WHERE chat = ? AND ended_at >= ? AND ended_at < ? AND voter <> target GROUP BY voter, target')
    .all(chat, window.start, window.end)) votes.set(`${r.voter}>${r.target}`, r.n)
  let best = null
  for (const key of votes.keys()) {
    const [a, b] = key.split('>')
    if (a > b) continue // chaque paire une seule fois
    const ab = votes.get(`${a}>${b}`) || 0
    const ba = votes.get(`${b}>${a}`) || 0
    const m = Math.min(ab, ba)
    if (m < 2) continue
    const score = m * 1000 + ab + ba
    if (!best || score > best.score) best = { a, b, ab, ba, score }
  }
  if (!best) return null
  const A = who(d, chat, best.a)
  const B = who(d, chat, best.b)
  return A && B ? { a: A, b: B, ab: best.ab, ba: best.ba } : null
}

// Records battus pendant la semaine (par rapport à tout ce qui précède) : [{ icon, title, holder | null, plain?, value, detail }], 3 au plus.
// Séries de victoires, plus gros score hebdomadaire, plus grand bluff (loup gagnant), plus longue et plus grosse partie.
export const recordsBroken = (chat, window) => {
  const d = getDb()
  const out = []

  // Série de victoires d’affilée : la plus longue atteinte dans la fenêtre, si elle dépasse tout ce qui précède
  let bestBefore = 0
  let cand = null
  let run = 0
  let cur = null
  for (const r of d.prepare('SELECT num, ended_at, won FROM player_games WHERE chat = ? ORDER BY num, ended_at, id').all(chat)) {
    if (r.num !== cur) {
      cur = r.num
      run = 0
    }
    run = r.won ? run + 1 : 0
    if (r.ended_at < window.start) bestBefore = Math.max(bestBefore, run)
    else if (r.ended_at < window.end && run > (cand?.run || 0)) cand = { num: r.num, run }
  }
  if (cand && cand.run >= 3 && cand.run > bestBefore) {
    const p = who(d, chat, cand.num)
    if (p) out.push({ icon: '🔥', title: 'Nouveau record : plus longue série', holder: p, value: `${cand.run} d’affilée`, detail: '' })
  }

  // Plus gros score : le plus de victoires d’un joueur sur la semaine
  const before = new Map()
  const inside = new Map()
  for (const r of d.prepare('SELECT num, ended_at, won FROM player_games WHERE chat = ? AND ended_at < ?').all(chat, window.end)) {
    if (r.ended_at >= window.start) inside.set(r.num, (inside.get(r.num) || 0) + r.won)
    else {
      const k = `${r.num}|${weekStart(r.ended_at)}`
      before.set(k, (before.get(k) || 0) + r.won)
    }
  }
  const bestWeekBefore = Math.max(0, ...before.values())
  const topInside = [...inside.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]
  if (topInside && topInside[1] >= 2 && topInside[1] > bestWeekBefore) {
    const p = who(d, chat, topInside[0])
    if (p) out.push({ icon: '🏅', title: 'Nouveau record : plus gros score', holder: p, value: `${topInside[1]} victoires`, detail: 'en une semaine' })
  }

  // Plus grand bluff : un loup gagnant avec le plus de votes contre lui dans la partie
  const bluff = (range) =>
    d
      .prepare(
        `SELECT pg.num, COUNT(v.id) AS received FROM player_games pg JOIN game_history gh ON gh.id = pg.game_id AND gh.winner = 'loups'
         LEFT JOIN vote_log v ON v.game_id = pg.game_id AND v.target = pg.num
         WHERE pg.chat = ? AND pg.role = 'loup' AND pg.won = 1 AND pg.ended_at >= ? AND pg.ended_at < ?
         GROUP BY pg.game_id, pg.num ORDER BY received DESC, pg.num ASC LIMIT 1`
      )
      .get(chat, range[0], range[1])
  const bBefore = bluff([0, window.start])?.received || 0
  const bIn = bluff([window.start, window.end])
  if (bIn && bIn.received >= 2 && bIn.received > bBefore) {
    const p = who(d, chat, bIn.num)
    if (p) out.push({ icon: '🎭', title: 'Nouveau record : plus grand bluff', holder: p, value: `${bIn.received} votes`, detail: 'contre un loup gagnant' })
  }

  // Parties : la plus longue (en nuits) et la plus grosse (en joueurs)
  const game = (col, range) => d.prepare(`SELECT MAX(${col}) AS m FROM game_history WHERE chat = ? AND ended_at >= ? AND ended_at < ?`).get(chat, range[0], range[1]).m || 0
  const nightsIn = game('nights', [window.start, window.end])
  if (nightsIn >= 3 && nightsIn > game('nights', [0, window.start])) out.push({ icon: '⏳', title: 'Nouveau record : plus longue partie', holder: null, plain: `${nightsIn} nuits`, value: '', detail: '' })
  const playersIn = game('players', [window.start, window.end])
  if (playersIn >= 6 && playersIn > game('players', [0, window.start])) out.push({ icon: '👥', title: 'Nouveau record : plus grosse partie', holder: null, plain: `${playersIn} joueurs`, value: '', detail: '' })

  return out.slice(0, 3)
}

// Défis presque réussis : pour les joueurs qui ont joué dans la fenêtre, le titre le plus proche s’il reste au plus REMINDER_MAX_LEFT.
// [{ jid, name, label, what, have, need, left }], 4 au plus, les plus proches du but d’abord.
export const challengesOf = (chat, window, max = REMINDER_MAX_LEFT) => {
  const out = []
  for (const e of weeklyTop(chat, window, 1000)) {
    const next = titleProgress(titleStats(chat, e.num)).next
    if (!next) continue
    const left = next.need - next.have
    if (next.have >= 1 && left >= 1 && left <= max) out.push({ jid: e.jid, name: e.name, label: next.label, what: next.what, have: next.have, need: next.need, left })
  }
  return out.sort((a, b) => a.left - b.left || b.have / b.need - a.have / a.need || (a.jid < b.jid ? -1 : 1)).slice(0, 4)
}
