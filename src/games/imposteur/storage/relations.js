// Relations entre joueurs d'un groupe : qui vote contre qui, qui joue avec qui. Alimente les rivalités, les duos et la carte /versus.
import { getDb } from './db.js'

// Enregistre les votes d'une manche : pairs = [[numéro du votant, numéro du suspect]]
export const recordAccusations = (groupJid, gameId, pairs, ts = Date.now()) => {
  if (!pairs.length) return
  const db = getDb()
  const ins = db.prepare('INSERT INTO accusations (group_jid, game_id, voter, target, ts) VALUES (?, ?, ?, ?, ?)')
  db.exec('BEGIN')
  try {
    for (const [v, t] of pairs) ins.run(groupJid, gameId, v, t, ts)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// Nombre de votes de `voter` contre `target` (sans la partie `exceptGame`, pour savoir ce qui vient de changer)
export const accusationCount = (groupJid, voter, target, exceptGame = null) =>
  getDb()
    .prepare('SELECT COUNT(*) AS n FROM accusations WHERE group_jid = ? AND voter = ? AND target = ? AND game_id IS NOT ?')
    .get(groupJid, voter, target, exceptGame).n

// Total de votes émis par un joueur (pour savoir s'il « s'acharne » sur quelqu'un)
export const votesCast = (groupJid, voter, exceptGame = null) =>
  getDb().prepare('SELECT COUNT(*) AS n FROM accusations WHERE group_jid = ? AND voter = ? AND game_id IS NOT ?').get(groupJid, voter, exceptGame).n

// Parties jouées par les deux joueurs : { together, sameTeam, sameTeamWins, versus, aWinsVs, bWinsVs }
//  • sameTeam : même camp (deux civils, ou deux imposteurs) ; sameTeamWins : victoires du camp commun
//  • versus : l'un imposteur, l'autre civil ; aWinsVs / bWinsVs : qui a gagné ces parties
export const headToHead = (groupJid, a, b, exceptGame = null) => {
  const rows = getDb()
    .prepare(
      `SELECT x.role AS ra, y.role AS rb, x.won AS wa, y.won AS wb
       FROM results x JOIN results y ON x.game_id = y.game_id AND x.group_jid = y.group_jid
       WHERE x.group_jid = ? AND x.num = ? AND y.num = ? AND x.game_id IS NOT ?`
    )
    .all(groupJid, a, b, exceptGame)
  const out = { together: rows.length, sameTeam: 0, sameTeamWins: 0, versus: 0, aWinsVs: 0, bWinsVs: 0 }
  for (const r of rows) {
    if (r.ra === r.rb) {
      out.sameTeam++
      if (r.wa) out.sameTeamWins++
    } else {
      out.versus++
      if (r.wa) out.aWinsVs++
      if (r.wb) out.bWinsVs++
    }
  }
  return out
}

// Votes de a contre b et de b contre a
export const duelVotes = (groupJid, a, b, exceptGame = null) => ({
  aToB: accusationCount(groupJid, a, b, exceptGame),
  bToA: accusationCount(groupJid, b, a, exceptGame),
})

// Rivalité de la période : le duo qui s'est le plus accusé (au moins 1 vote dans chaque sens, sinon au moins 3 votes à sens unique).
// Retourne { a, b, aToB, bToA } (numéros) ou null.
export const periodRivalry = (groupJid, { since = 0, until = 8.64e15 } = {}) => {
  const rows = getDb()
    .prepare('SELECT voter, target, COUNT(*) AS n FROM accusations WHERE group_jid = ? AND ts >= ? AND ts < ? GROUP BY voter, target')
    .all(groupJid, since, until)
  const dir = new Map(rows.map((r) => [`${r.voter}>${r.target}`, Number(r.n)]))
  let best = null
  for (const r of rows) {
    const aToB = dir.get(`${r.voter}>${r.target}`)
    const bToA = dir.get(`${r.target}>${r.voter}`) || 0
    if (r.voter > r.target && bToA) continue // paire mutuelle déjà vue dans l'autre sens
    const mutual = Math.min(aToB, bToA)
    const score = mutual * 100 + aToB + bToA
    if (!mutual && aToB < 3) continue
    if (!best || score > best.score) best = { a: r.voter, b: r.target, aToB, bToA, score }
  }
  return best && { a: best.a, b: best.b, aToB: best.aToB, bToA: best.bToA }
}

// Relations d'un joueur d'après les votes (tout l'historique du groupe) :
//  • nemesis : celui qui l'accuse le plus (avec la part d'accusations à tort, quand il était civil), au moins MIN_TIE_VOTES votes
//  • hunter  : celui qui l'a le plus souvent démasqué (il était imposteur, l'autre a voté contre lui)
//  • victim  : celui qu'il a le plus souvent démasqué (l'autre était imposteur)
// Chaque entrée : { num, name, n, wrong? } ou null.
export const MIN_TIE_VOTES = 3
export const playerTies = (groupJid, num) => {
  const db = getDb()
  const nameOf = (n) => db.prepare('SELECT name FROM results WHERE group_jid = ? AND num = ? AND name IS NOT NULL ORDER BY id DESC LIMIT 1').get(groupJid, n)?.name || null
  const top = (sql, min, ...args) => {
    const r = db.prepare(sql).get(groupJid, num, ...args)
    return r && Number(r.n) >= min ? { num: r.other, name: nameOf(r.other), n: Number(r.n), wrong: Number(r.wrong ?? 0) } : null
  }
  const nemesis = top(
    `SELECT a.voter AS other, COUNT(*) AS n, SUM(CASE WHEN r.role = 'civil' THEN 1 ELSE 0 END) AS wrong
     FROM accusations a JOIN results r ON r.game_id = a.game_id AND r.group_jid = a.group_jid AND r.num = a.target
     WHERE a.group_jid = ? AND a.target = ? AND a.voter <> a.target GROUP BY a.voter ORDER BY n DESC, wrong DESC LIMIT 1`,
    MIN_TIE_VOTES
  )
  const hunter = top(
    `SELECT a.voter AS other, COUNT(*) AS n
     FROM accusations a JOIN results r ON r.game_id = a.game_id AND r.group_jid = a.group_jid AND r.num = a.target
     WHERE a.group_jid = ? AND a.target = ? AND r.role = 'imposteur' AND a.voter <> a.target GROUP BY a.voter ORDER BY n DESC LIMIT 1`,
    2
  )
  const victim = top(
    `SELECT a.target AS other, COUNT(*) AS n
     FROM accusations a JOIN results r ON r.game_id = a.game_id AND r.group_jid = a.group_jid AND r.num = a.target
     WHERE a.group_jid = ? AND a.voter = ? AND r.role = 'imposteur' AND a.target <> a.voter GROUP BY a.target ORDER BY n DESC LIMIT 1`,
    2
  )
  return { nemesis, hunter, victim }
}
