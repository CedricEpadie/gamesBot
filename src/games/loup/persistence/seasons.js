// 🏆 Saisons : classement de saison, héritage (reset doux), clôture et champions.
// Points de saison = victoires + MVP_WEEK_BONUS par semaine où l’on a été MVP + héritage de la saison précédente.
// Comme pour les semaines, rien n’est remis à zéro en base : une saison est une fenêtre de dates sur le journal des parties.
import { getDb, transaction } from './db.js'
import { MVP_WEEK_BONUS, SEASON_CARRY, SEASON_MIN_GAMES } from '../config.js'
import { seasonWeeks } from '../periods.js'
import { weeklyMvp } from './stats.js'

const rate = (e) => (e.played ? e.wins / e.played : 0)

// Classement d’une saison (season = { number, start, end } de periods.js). Seules les semaines TERMINÉES (fin ≤ now) donnent leur bonus MVP.
// Retourne [{ num, jid, name, played, wins, mvps, carry, points }], du premier au dernier.
export const seasonStandings = (chat, season, now = Date.now()) => {
  const d = getDb()
  const rows = d
    .prepare(
      `SELECT g.num, p.jid, p.name, COUNT(*) AS played, SUM(g.won) AS wins
       FROM player_games g JOIN players p ON p.chat = g.chat AND p.num = g.num
       WHERE g.chat = ? AND g.ended_at >= ? AND g.ended_at < ? GROUP BY g.num`
    )
    .all(chat, season.start, season.end)
  const by = new Map(rows.map((r) => [r.num, { num: r.num, jid: r.jid, name: r.name, played: r.played, wins: r.wins, mvps: 0, carry: 0 }]))
  for (const w of seasonWeeks(season)) {
    if (w.end > now) continue
    const mvp = weeklyMvp(chat, w)
    if (mvp && by.has(mvp.num)) by.get(mvp.num).mvps++
  }
  for (const c of d.prepare('SELECT num, points FROM season_carry WHERE chat = ? AND season = ?').all(chat, season.number)) {
    let e = by.get(c.num)
    if (!e) {
      const p = d.prepare('SELECT jid, name FROM players WHERE chat = ? AND num = ?').get(chat, c.num)
      if (!p) continue
      e = { num: c.num, jid: p.jid, name: p.name, played: 0, wins: 0, mvps: 0, carry: 0 }
      by.set(c.num, e)
    }
    e.carry = c.points
  }
  return [...by.values()]
    .map((e) => ({ ...e, points: e.wins + MVP_WEEK_BONUS * e.mvps + e.carry }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || rate(b) - rate(a) || a.played - b.played || (a.num < b.num ? -1 : 1))
}

// Champion : le mieux classé ayant au moins SEASON_MIN_GAMES parties dans la saison et au moins 1 point ; sinon null
export const seasonChampion = (standings) => standings.find((e) => e.played >= SEASON_MIN_GAMES && e.points > 0) || null

// Clôt une saison terminée pour un groupe (une seule fois) : enregistre le champion et l’héritage de la saison suivante
// (SEASON_CARRY × points, arrondi à l’inférieur). Retourne { season, standings, champion } ou null si déjà close.
export const closeSeason = (chat, season, now = Date.now()) =>
  transaction((d) => {
    if (d.prepare('SELECT 1 FROM season_closed WHERE chat = ? AND season = ?').get(chat, season.number)) return null
    const standings = seasonStandings(chat, season, season.end)
    const champion = seasonChampion(standings)
    d.prepare('INSERT INTO season_closed (chat, season) VALUES (?, ?)').run(chat, season.number)
    if (champion) d.prepare('INSERT INTO season_champions (chat, season, num, points, at) VALUES (?, ?, ?, ?, ?)').run(chat, season.number, champion.num, champion.points, now)
    const put = d.prepare('INSERT OR REPLACE INTO season_carry (chat, season, num, points) VALUES (?, ?, ?, ?)')
    for (const e of standings) {
      const carry = Math.floor(e.points * SEASON_CARRY)
      if (carry > 0) put.run(chat, season.number + 1, e.num, carry)
    }
    return { season, standings, champion }
  })

// Dernier champion du groupe : { season, points, jid, name } ou null
export const lastChampion = (chat) =>
  getDb()
    .prepare(
      `SELECT c.season, c.points, p.jid, p.name FROM season_champions c
       JOIN players p ON p.chat = c.chat AND p.num = c.num WHERE c.chat = ? ORDER BY c.season DESC LIMIT 1`
    )
    .get(chat) || null

// Nombre de saisons gagnées par un joueur (titre « Champion de saison »)
export const championCount = (chat, num) => getDb().prepare('SELECT COUNT(*) AS n FROM season_champions WHERE chat = ? AND num = ?').get(chat, num).n

// Rappels du dimanche déjà envoyés
export const weekReminded = (chat, weekStartMs) => !!getDb().prepare('SELECT 1 FROM reminders WHERE chat = ? AND week_start = ?').get(chat, weekStartMs)
export const markWeekReminded = (chat, weekStartMs) => {
  getDb().prepare('INSERT OR IGNORE INTO reminders (chat, week_start) VALUES (?, ?)').run(chat, weekStartMs)
}
