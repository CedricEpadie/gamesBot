// Saisons de plusieurs semaines (SEASON_WEEKS, 4 par défaut) : un classement de saison qui repart de zéro à chaque saison
// (les statistiques, titres et classements « depuis le début » ne changent jamais), un champion de saison et une annonce de clôture.
import { config } from '../config.js'
import { tag } from '../core/utils.js'
import { getSetting, setSetting } from '../storage/settings.js'
import { seasonOf, seasonWindow, seasonLabel, seasonRanking, seasonProgress, groupsInWindow, recordSeasonChampion, seasonChampion, groupStats } from '../storage/scores.js'
import { sayVisual } from '../render/svg.js'
import { rankingSvg } from '../render/ranking.js'
import { count } from './wording.js'
import { deliver, betweenGroups } from './broadcast.js'

const MEDALS = ['🥇', '🥈', '🥉']
const podiumLines = (rows) => rows.slice(0, 3).map((r, i) => `${MEDALS[i]} ${tag(r.jid)} — ${count(r.points, 'pt')} • ${count(r.wins, 'victoire')} / ${count(r.games, 'partie')}`)

// Texte « où en est la saison » (pour /saison)
export const seasonHeader = (now = new Date(Date.now())) => {
  const sp = seasonProgress(now)
  return `🏁 *Saison ${sp.n}* (${seasonLabel(sp.n)}) — semaine ${sp.week}/${sp.weeks}, ${sp.daysLeft > 1 ? `${sp.daysLeft} jours restants` : 'dernier jour'}`
}

// Annonce de clôture : une seule fois par groupe et par saison. Retourne le nombre d'annonces envoyées.
export const announceSeasonEnd = async (now = new Date(Date.now()), { pause = false } = {}) => {
  const n = seasonOf(now) - 1
  if (n < 1) return 0
  let sent = 0
  for (const group of groupsInWindow(seasonWindow(n))) {
    if (Number(getSetting(group, 'saison_closed', 0)) >= n) continue
    const rows = seasonRanking(group, n, 10)
    if (!rows.length) continue
    const champ = rows[0]
    recordSeasonChampion(group, n, { num: champ.num, jid: champ.jid, points: champ.points })
    const games = rows.reduce((t, r) => t + r.games, 0)
    const crowns = groupStats(group).get(champ.num)?.seasonTitles || 1
    const ok = await deliver(group, 'fin de saison', async () => (await sayVisual(group, {
      svg: () => rankingSvg(rows, { title: `SAISON ${n} — CLASSEMENT FINAL`, subtitle: `Saison ${seasonLabel(n)}`, mvp: true }),
      caption:
        `🏁 *Fin de la saison ${n} !* (${seasonLabel(n)})\n\n👑 *Champion de la saison* : ${tag(champ.jid)} — ${count(champ.points, 'point')}, ${count(champ.wins, 'victoire')} !${crowns > 1 ? ` (${count(crowns, 'saison remportée', 'saisons remportées')})` : ''}\n\n${podiumLines(rows).join('\n')}\n\n` +
        `🎮 ${count(games, 'partie jouée', 'parties jouées')} par ${count(rows.length, 'joueur')} cette saison.\n🆕 *Saison ${n + 1}* : le classement de saison repart de zéro — tes statistiques, tes niveaux et tes titres restent ! ${config.prefix}imposteur saison : le classement de saison`,
      mentions: [...new Set(rows.slice(0, 3).map((r) => r.jid))],
      fallback: `🏁 Fin de la saison ${n} (${seasonLabel(n)}) !\n\n👑 Champion : ${tag(champ.jid)} — ${count(champ.points, 'point')}\n\n${podiumLines(rows).join('\n')}\n\n🆕 Saison ${n + 1} : le classement de saison repart de zéro.`,
      fallbackMentions: rows.slice(0, 3).map((r) => r.jid),
    })).ok)
    if (!ok) continue
    setSetting(group, 'saison_closed', n)
    sent++
    await betweenGroups(pause)
  }
  return sent
}

export { seasonChampion }
