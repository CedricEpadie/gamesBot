// Semaines : le classement repart de zéro chaque lundi (heure locale du serveur). Au changement de semaine, le bot annonce le MVP
// et le podium de la semaine écoulée dans chaque groupe qui a joué, avec quelques récompenses, et retient le MVP (titre « MVP de la semaine »).
import { config } from '../config.js'
import { tag } from '../core/utils.js'
import { cleanName } from './players.js'
import { isConnected } from '../core/heartbeat.js'
import { getSetting, setSetting } from '../storage/settings.js'
import { groupsWithGames, weekRanking, weekKey, previousWeekKey, weekLabel, weekWindow, groupStats, recordChampion, challengeDone, seasonProgress } from '../storage/scores.js'
import { sayVisual } from '../render/svg.js'
import { say } from '../whatsapp/messenger.js'
import { weeklySvg } from '../render/weekly.js'
import { periodRivalry } from '../storage/relations.js'
import { groupRecords, brokenRecords } from '../storage/records.js'
import { activeTheme, greeting } from '../render/seasonal.js'
import { seerRanking } from '../storage/bets.js'
import { weekChallenges } from './challenges.js'
import { count } from './wording.js'
import { announceSeasonEnd } from './saisons.js'
import { deliver, betweenGroups } from './broadcast.js'

const MEDALS = ['🥇', '🥈', '🥉']

// Récompenses de la semaine : le meilleur de chaque domaine (un joueur par récompense, au moins `min` pour la mériter)
const AWARDS = [
  { icon: '🥷', name: 'Roi du bluff', of: (s) => s.impWins, min: 1, unit: (n) => count(n, 'victoire') + ' en imposteur' },
  { icon: '🔍', name: 'Fin limier', of: (s) => s.rightVotes, min: 2, unit: (n) => count(n, 'imposteur') + ' démasqué' + (n > 1 ? 's' : '') },
  { icon: '🔥', name: 'Meilleure série', of: (s) => s.bestStreak, min: 2, unit: (n) => `${n} victoires d’affilée` },
  { icon: '🎯', name: 'Voleur de mots', of: (s) => s.stolen, min: 1, unit: (n) => count(n, 'mot') + ' deviné' + (n > 1 ? 's' : '') },
  { icon: '🎮', name: 'Le plus assidu', of: (s) => s.games, min: 3, unit: (n) => count(n, 'partie') },
]
export const weekAwards = (stats) => {
  const out = []
  for (const a of AWARDS) {
    const ranked = [...stats.values()].filter((s) => a.of(s) >= a.min).sort((x, y) => a.of(y) - a.of(x) || y.points - x.points)
    const best = ranked[0]
    if (best && !(ranked[1] && a.of(ranked[1]) === a.of(best) && ranked[1].points === best.points)) out.push({ ...a, player: best, value: a.of(best) })
  }
  return out
}

// Annonce le MVP et le podium de la semaine précédente dans les groupes concernés (une seule fois par groupe et par semaine)
export const announceSeasons = async (now = new Date(Date.now()), { pause = false } = {}) => {
  const key = previousWeekKey(now)
  let sent = 0
  for (const group of groupsWithGames(key)) {
    if (getSetting(group, 'season_announced') === key) continue
    const rows = weekRanking(group, key, 10)
    if (!rows.length) continue
    const label = weekLabel(key)
    const mvp = rows[0]
    recordChampion(group, key, mvp.num)
    const stats = groupStats(group, weekWindow(key))
    const jidOf = new Map(rows.map((r) => [r.num, r.jid]))
    const podium = rows.slice(0, 3).map((r, i) => `${MEDALS[i]} ${tag(r.jid)} — ${count(r.points, 'pt')} • ${count(r.wins, 'victoire')}`)
    const won = weekAwards(stats).filter((a) => jidOf.has(a.player.num))
    const awards = won.map((a) => `${a.icon} ${a.name} : ${tag(jidOf.get(a.player.num))} (${a.unit(a.value)})`)
    awards.winners = won.map((a) => jidOf.get(a.player.num))
    const seer = seerRanking(group, weekWindow(key), 1)[0]
    if (seer && seer.hits >= 1) {
      awards.push(`🔮 Voyant de la semaine : ${tag(seer.jid)} (${count(seer.hits, 'bonne devinette', 'bonnes devinettes')})`)
      awards.winners.push(seer.jid)
    }
    const defis = [...stats.values()].reduce((n, s) => n + weekChallenges(group, key).filter((c) => (c.of(s) || 0) >= c.goal).length, 0)

    // Rivalité de la semaine et record battu (affichés sur la carte et dans la légende)
    const win = weekWindow(key)
    const rv = periodRivalry(group, win)
    const who = (n) => stats.get(n)
    const rivalry = rv && who(rv.a) && who(rv.b) ? { ...rv, aName: cleanName(who(rv.a).name) || `+${rv.a}`, bName: cleanName(who(rv.b).name) || `+${rv.b}`, aJid: who(rv.a).jid, bJid: who(rv.b).jid } : null
    const broken = brokenRecords(groupRecords(group, { until: win.since }), groupRecords(group, { until: win.until }))[0]
    const record = broken ? { title: broken.title, text: broken.text, holder: cleanName(broken.holders[0]?.name) || `+${broken.holders[0]?.num}`, jid: broken.holders[0]?.jid } : null
    const sp = seasonProgress(new Date(win.since))
    const voyant = seer && seer.hits >= 1 ? { ...seer, name: who(seer.num)?.name } : null
    const cardAwards = won.map((a) => ({ name: a.name, player: a.player.name || `+${a.player.num}`, unit: a.unit(a.value) }))

    const theme = activeTheme(now)
    const hello = theme ? `${greeting(theme)}\n\n` : ''
    const ok = await deliver(group, 'résumé de la semaine', async () => (await sayVisual(group, {
      svg: () => weeklySvg({ label, rows, voyant, rivalry, record, awards: cardAwards, season: sp.n >= 1 ? sp : null }),
      caption:
        `${hello}🏆 *Fin de la semaine (${label}) !*\n\n👑 *MVP de la semaine* : ${tag(mvp.jid)} — ${count(mvp.points, 'point')}, ${count(mvp.wins, 'victoire')} !\n\n${podium.join('\n')}` +
        (awards.length ? `\n\n${awards.join('\n')}` : '') +
        (rivalry ? `\n\n⚔️ Rivalité de la semaine : ${tag(rivalry.aJid)} et ${tag(rivalry.bJid)} (${rivalry.aToB} contre ${rivalry.bToA} votes)` : '') +
        (record ? `\n📈 Record battu : ${record.title} — ${record.text}${record.jid ? ` (${tag(record.jid)})` : ''}` : '') +
        (defis ? `\n\n🎯 ${count(defis, 'défi relevé', 'défis relevés')} cette semaine.` : '') +
        (sp.n >= 1 ? `\n\n🏁 Saison ${sp.n} : semaine ${sp.week}/${sp.weeks}${sp.last ? ' (la dernière !)' : ''} — ${config.prefix}imposteur saison` : '') +
        `\n\n🆕 Nouvelle semaine : les compteurs repartent à zéro (tes statistiques et tes titres restent). ${config.prefix}imposteur top : classement de la semaine • ${config.prefix}imposteur top global : depuis le début`,
      mentions: [...new Set([...rows.slice(0, 3).map((r) => r.jid), ...awards.winners, ...(rivalry ? [rivalry.aJid, rivalry.bJid] : []), ...(record?.jid ? [record.jid] : [])])],
    })).ok)
    if (!ok) continue
    setSetting(group, 'season_announced', key)
    sent++
    await betweenGroups(pause)
  }
  return sent
}

// Rappel du dimanche (à partir de 18 h) : MVP provisoire, écart avec le 2e, défis presque réussis. Une seule fois par groupe et par semaine.
export const REMIND_HOUR = 18
export const remindWeek = async (now = new Date(Date.now()), { pause = false } = {}) => {
  if (now.getDay() !== 0 || now.getHours() < REMIND_HOUR) return 0
  const key = weekKey(now)
  const hoursLeft = 24 - now.getHours()
  let sent = 0
  for (const group of groupsWithGames(key)) {
    if (getSetting(group, 'week_reminded') === key) continue
    const rows = weekRanking(group, key, 10)
    if (!rows.length) continue
    const stats = groupStats(group, weekWindow(key))
    const mvp = rows[0]
    const gap = rows[1] ? mvp.points - rows[1].points : null
    // Défis presque réussis : au moins la moitié faite, pas encore relevé ; les plus proches d'abord
    const near = []
    const jidOf = new Map(rows.map((r) => [r.num, r.jid]))
    for (const c of weekChallenges(group, key)) {
      for (const s of stats.values()) {
        const v = c.of(s) || 0
        if (v >= c.goal || v * 2 < c.goal || challengeDone(group, key, c.id, s.num)) continue
        near.push({ c, jid: s.jid || jidOf.get(s.num), v, left: c.goal - v, ratio: v / c.goal })
      }
    }
    near.sort((a, b) => b.ratio - a.ratio || a.left - b.left)
    const nearLines = near.slice(0, 4).map((x) => `${x.c.tier.icon} ${tag(x.jid)} : encore ${x.left} pour « ${x.c.text.toLowerCase()} » (${x.v}/${x.c.goal})`)
    const theme = activeTheme(now)
    const text =
      `${theme ? `${greeting(theme)}\n\n` : ''}⏰ *Dernières heures de la semaine !* Il reste environ ${hoursLeft} h avant la remise à zéro (${weekLabel(key)}).\n\n` +
      `👑 *MVP provisoire* : ${tag(mvp.jid)} — ${count(mvp.points, 'point')}${gap === null ? '' : gap === 0 ? ` (à égalité avec ${tag(rows[1].jid)} !)` : ` (${count(gap, 'point')} d’avance sur ${tag(rows[1].jid)})`}` +
      (seasonProgress(now).last && seasonProgress(now).n >= 1 ? `\n🏁 *Dernière semaine de la saison ${seasonProgress(now).n}* : le champion de saison est couronné lundi !` : '') +
      (rows[1] && gap !== null && gap <= 6 ? `\n🔥 ${tag(rows[1].jid)} peut encore tout renverser : une partie suffit !` : '') +
      (nearLines.length ? `\n\n🎯 *Défis presque réussis*\n${nearLines.join('\n')}` : '') +
      `\n\n🎮 Une dernière partie ? *${config.prefix}imposteur* • ${config.prefix}imposteur top : le classement • ${config.prefix}imposteur defis : les défis`
    if (!(await deliver(group, 'rappel du dimanche', () => say(group, text, [...new Set([mvp.jid, rows[1]?.jid, ...near.slice(0, 4).map((x) => x.jid)].filter(Boolean))])))) continue
    setSetting(group, 'week_reminded', key)
    sent++
    await betweenGroups(pause)
  }
  return sent
}

// Vérifie régulièrement (le bot doit être connecté pour écrire dans les groupes)
export const startSeasons = () => {
  let running = false
  const run = async () => {
    if (!isConnected() || running) return
    running = true // les annonces se font l'une après l'autre (avec une pause entre les groupes), jamais en parallèle
    const now = new Date(Date.now())
    for (const [label, fn] of [
      ['annonce de la semaine', () => announceSeasons(now, { pause: true })],
      ['annonce de la saison', () => announceSeasonEnd(now, { pause: true })],
      ['rappel du dimanche', () => remindWeek(now, { pause: true })],
    ]) {
      try {
        await fn()
      } catch (e) {
        console.error(`[imposteur] ${label} :`, e.message)
      }
    }
    running = false
  }
  const first = setTimeout(run, 60_000)
  const timer = setInterval(run, 30 * 60_000)
  first.unref?.()
  timer.unref()
  return timer
}
