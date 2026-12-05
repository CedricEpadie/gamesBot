// Panthéon du groupe : les records à vie, calculés depuis la table `results` (rien de plus à stocker).
// Chaque record : { id, title, value, text (valeur en clair), holders: [{ jid, name }] } ; les ex æquo sont tous cités.
import { getDb } from './db.js'
import { groupStats, weekKey } from './scores.js'

const MAX_HOLDERS = 3

// Détenteurs d'un record : ceux dont la valeur est la plus haute (au moins `min`)
const best = (items, valueOf, min = 1) => {
  let top = min - 1
  for (const it of items) top = Math.max(top, valueOf(it))
  if (top < min) return null
  const seen = new Set()
  const holders = []
  for (const it of items) {
    if (valueOf(it) === top && !seen.has(it.num)) {
      seen.add(it.num)
      holders.push({ num: it.num, jid: it.jid, name: it.name })
    }
  }
  return { value: top, holders: holders.slice(0, MAX_HOLDERS) }
}

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`

// `until` : relevé « tel qu'il était » à cette date (ms) — sert à trouver les records battus pendant une semaine
export const groupRecords = (groupJid, { until = 8.64e15 } = {}) => {
  const rows = getDb().prepare('SELECT game_id, num, jid, name, role, won, points, ts, right, stolen FROM results WHERE group_jid = ? AND ts < ? ORDER BY id').all(groupJid, until)
  if (!rows.length) return []
  const size = new Map() // partie → nombre de joueurs
  for (const r of rows) size.set(r.game_id, (size.get(r.game_id) || 0) + 1)
  const weeks = new Map() // joueur + semaine → points
  for (const r of rows) {
    const k = `${r.num}|${weekKey(new Date(r.ts))}`
    const cur = weeks.get(k) || { num: r.num, jid: r.jid, name: r.name, points: 0 }
    cur.points += r.points
    cur.jid = r.jid
    cur.name = r.name || cur.name
    weeks.set(k, cur)
  }
  const players = [...groupStats(groupJid, { until }).values()]
  const out = []
  const add = (id, title, found, text) => found && out.push({ id, title, value: found.value, text: text(found.value), holders: found.holders })

  add('streak', 'Plus longue série de victoires', best(players, (s) => s.bestStreak, 2), (v) => plural(v, 'victoire', 'victoires') + ' d’affilée')
  add('game', 'Plus gros score en une partie', best(rows, (r) => r.points, 3), (v) => plural(v, 'point', 'points'))
  add('week', 'Meilleure semaine', best([...weeks.values()], (w) => w.points, 5), (v) => plural(v, 'point', 'points'))
  // Grand bluff : victoire d'imposteur dans la plus grande partie
  add('bluff', 'Plus grand bluff', best(rows.filter((r) => r.role === 'imposteur' && r.won), (r) => size.get(r.game_id), 4), (v) => `imposteur vainqueur à ${v} joueurs`)
  add('limier', 'Meilleur flair en une partie', best(rows, (r) => r.right, 2), (v) => plural(v, 'imposteur démasqué', 'imposteurs démasqués') + ' par ses votes')
  add('voleur', 'Roi du vol de mots', best(players, (s) => s.stolen, 2), (v) => plural(v, 'mot deviné', 'mots devinés'))
  add('mvp', 'Plus de MVP de la semaine', best(players, (s) => s.champSeasons, 1), (v) => plural(v, 'semaine', 'semaines') + ' de MVP')
  add('days', 'Plus de jours de suite', best(players, (s) => s.bestDayStreak, 3), (v) => plural(v, 'jour', 'jours') + ' de suite')
  add('games', 'Le plus de parties jouées', best(players, (s) => s.games, 5), (v) => plural(v, 'partie', 'parties'))
  return out
}

// Records battus entre deux relevés (avant / après une partie) : seuls ceux qui existaient déjà peuvent être « battus »
export const brokenRecords = (before, after) => {
  const old = new Map(before.map((r) => [r.id, r]))
  return after.filter((r) => old.has(r.id) && r.value > old.get(r.id).value).map((r) => ({ ...r, previous: old.get(r.id) }))
}
