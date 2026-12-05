// Carte d'identité d'un groupe : parties jouées, taux de victoire de l'imposteur, jour et heure favoris, pack favori, style dominant.
// Différent du panthéon (/records), qui ne garde que les records individuels. Heure locale du serveur (variable TZ).
import { getDb } from './db.js'
import { groupStats, withPeers } from './scores.js'
import { styleOf } from '../game/titles.js'
import { MIN_GAMES } from '../game/style.js'
import { packName } from './packstats.js'

export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

// Valeur la plus fréquente d'une liste ({ key, n }), la plus petite clé en cas d'égalité
const mode = (values) => {
  const m = new Map()
  for (const v of values) m.set(v, (m.get(v) || 0) + 1)
  const top = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]
  return top ? { key: top[0], n: top[1] } : null
}

export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

// Hall des prestiges : [{ num, name, n, ts }] (plus haut prestige d'abord, puis le plus ancien)
export const prestigeHall = (groupJid, limit = 5) => {
  const out = []
  for (const r of getDb().prepare("SELECT key, value FROM settings WHERE group_jid = ? AND key LIKE 'prestige:%'").all(groupJid)) {
    try {
      const v = JSON.parse(r.value)
      if (!v?.n) continue
      const num = r.key.slice(9)
      const name = getDb().prepare('SELECT name FROM results WHERE group_jid = ? AND num = ? AND name IS NOT NULL ORDER BY id DESC LIMIT 1').get(groupJid, num)?.name
      out.push({ num, name, n: v.n, ts: v.ts || 0 })
    } catch {
      /* ignoré */
    }
  }
  return out.sort((a, b) => b.n - a.n || a.ts - b.ts).slice(0, limit)
}

// Tendance : mois en cours et mois précédent (heure locale) { cur: {label, games, impRate}, prev: {...} }
const monthStats = (games, y, m) => {
  const list = games.filter((g) => {
    const d = new Date(Number(g.ts))
    return d.getFullYear() === y && d.getMonth() === m
  })
  return { label: MONTHS[m], games: list.length, impRate: list.length ? Math.round((100 * list.reduce((n, g) => n + Number(g.imp || 0), 0)) / list.length) : null }
}
export const trendOf = (games, now = new Date()) => {
  const y = now.getFullYear()
  const m = now.getMonth()
  return { cur: monthStats(games, y, m), prev: m === 0 ? monthStats(games, y - 1, 11) : monthStats(games, y, m - 1) }
}

export const groupIdentity = (groupJid) => {
  const db = getDb()
  const games = db
    .prepare("SELECT game_id, MIN(ts) AS ts, MAX(CASE WHEN role = 'imposteur' THEN won ELSE 0 END) AS imp, MAX(pack) AS pack, COUNT(*) AS players FROM results WHERE group_jid = ? GROUP BY game_id")
    .all(groupJid)
  if (!games.length) return null
  const total = games.length
  const impWins = games.reduce((n, g) => n + Number(g.imp || 0), 0)
  const dates = games.map((g) => new Date(Number(g.ts)))
  const day = mode(dates.map((d) => d.getDay()))
  const hour = mode(dates.map((d) => d.getHours()))
  const pack = mode(games.filter((g) => g.pack).map((g) => g.pack))
  const stats = groupStats(groupJid)
  const names = new Map()
  for (const s of stats.values()) {
    if (s.games < MIN_GAMES) continue
    const nick = styleOf(withPeers(stats, s.num)).nickname
    if (nick) names.set(nick, (names.get(nick) || 0) + 1)
  }
  const style = [...names].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || null
  return {
    games: total,
    players: stats.size,
    impRate: Math.round((100 * impWins) / total),
    day: day && { name: DAYS[day.key], share: Math.round((100 * day.n) / total) },
    hour: hour && { from: hour.key, share: Math.round((100 * hour.n) / total) },
    pack: pack && { id: pack.key, name: packName(pack.key), plain: packName(pack.key, { emoji: false }), games: pack.n },
    style: style && { nickname: style[0], players: style[1] },
    trend: trendOf(games, new Date(Date.now())),
    hall: prestigeHall(groupJid),
  }
}
