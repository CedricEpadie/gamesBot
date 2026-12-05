// 📰 Rendez-vous hebdomadaires du bot :
//  • le lundi (WEEKLY_ANNOUNCE_HOUR) : UNE carte « résumé de la semaine » par groupe où l’on a joué : MVP, voyant, rivalité, records battus,
//    et, quand une saison se termine, le champion de la saison (la clôture enregistre le champion et l’héritage de la saison suivante) ;
//  • le dimanche (WEEKLY_REMINDER_HOUR) : un rappel (MVP provisoire, défis presque réussis, point sur la saison).
// Rien n’est remis à zéro en base : une semaine ou une saison n’est qu’une fenêtre de dates (voir periods.js).
// Chaque groupe n’est servi qu’une fois par semaine ; un rendez-vous manqué (bot éteint) est rattrapé à la reconnexion, mais seul le plus récent.
import { P, WEEKLY_ANNOUNCE_HOUR, WEEKLY_REMINDER_HOUR } from './config.js'
import { games } from './state.js'
import { isConnected } from './whatsapp/socket.js'
import { say, sendInfoCard } from './whatsapp/messaging.js'
import { summaryCard } from './cards/insightCards.js'
import { chatsWithGames, markWeekAnnounced, weekAnnounced, weeklyMvp, weeklyTop } from './persistence/stats.js'
import { voyantsTop } from './persistence/social.js'
import { challengesOf, recordsBroken, rivalryOfWeek } from './persistence/recap.js'
import { closeSeason, markWeekReminded, seasonStandings, weekReminded } from './persistence/seasons.js'
import { dayHourOf, previousSeasonOf, previousWeek, seasonOf, weekLabel, weekStart, weekWindow } from './periods.js'
import { textName } from './cards/names.js'
import { num, tag } from './utils.js'

const HOUR = 3_600_000
const name = (e) => textName({ name: e.name, num: num(e.jid) }).slice(0, 24)
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`

// ───────── Résumé du lundi ─────────
// Retourne { rows (carte), lines (texte), mentions } pour la semaine `week`, ou null s’il n’y a rien à dire.
// closed = résultat de closeSeason() quand une saison vient de se terminer.
const buildSummary = (chat, week, closed) => {
  const rows = []
  const extra = []
  const mentions = []
  let head = ''

  const mvp = weeklyMvp(chat, week)
  if (mvp) {
    rows.push({ icon: '🏅', title: 'MVP de la semaine', holder: mvp, value: plural(mvp.wins, 'victoire'), detail: `${plural(mvp.played, 'partie')} • +${mvp.xp} XP` })
    head = `🏅 *MVP de la semaine* (${weekLabel(week)})\n👑 ${tag(mvp.jid)} — ${plural(mvp.wins, 'victoire')} / ${plural(mvp.played, 'partie')} • +${mvp.xp} XP`
    mentions.push(mvp.jid)
  }

  const voyant = voyantsTop(chat, week, 1)[0]
  if (voyant && voyant.wins >= 1) {
    rows.push({ icon: '🔮', title: 'Voyant de la semaine', holder: voyant, value: `${voyant.wins} bon${voyant.wins > 1 ? 's' : ''} pari${voyant.wins > 1 ? 's' : ''}`, detail: `sur ${voyant.played}` })
    extra.push(`🔮 Voyant de la semaine : ${name(voyant)} — ${voyant.wins} bon${voyant.wins > 1 ? 's' : ''} pari${voyant.wins > 1 ? 's' : ''} sur ${voyant.played}`)
  }

  const riv = rivalryOfWeek(chat, week)
  if (riv) {
    rows.push({ icon: '⚔️', title: 'Rivalité de la semaine', holder: { name: `${name(riv.a)} vs ${name(riv.b)}`, jid: riv.a.jid }, value: `${riv.ab}–${riv.ba}`, detail: 'votes croisés' })
    extra.push(`⚔️ Rivalité de la semaine : ${name(riv.a)} et ${name(riv.b)} — ${riv.ab} et ${riv.ba} votes l’un contre l’autre`)
  }

  for (const r of recordsBroken(chat, week)) {
    rows.push(r)
    extra.push(`🆕 ${r.title.replace('Nouveau record : ', 'Record battu : ')} — ${r.holder ? `${name(r.holder)} (${r.value}${r.detail ? `, ${r.detail}` : ''})` : r.plain}`)
  }

  if (closed) {
    const s = closed.season.number
    if (closed.champion) {
      const c = closed.champion
      rows.push({ icon: '🏆', title: `Champion de la saison ${s}`, holder: c, value: `${c.points} pts`, detail: `${plural(c.played, 'partie')}` })
      extra.push(`🏆 *Champion de la saison ${s}* : ${tag(c.jid)} — ${c.points} points (${c.wins} victoires${c.mvps ? `, ${plural(c.mvps, 'semaine')} de MVP` : ''})`)
      mentions.push(c.jid)
    } else extra.push(`🏆 Saison ${s} terminée : pas de champion (personne n’a atteint le minimum de parties).`)
    extra.push(`🔄 Nouvelle saison ${s + 1} : les classements de saison repartent, avec un petit héritage pour chacun !`)
  }
  if (!rows.length && !closed) return null
  if (!head) head = `📰 *Résumé de la semaine* (${weekLabel(week)})`
  return { rows, extra, head, mentions, mvp, closed }
}

const announce = async (chat, week, s) => {
  const label = weekLabel(week)
  const tail = `\n\n🔄 Nouvelle semaine : les scores repartent à zéro !\n🏆 *${P}loup top* : classement de la semaine • *${P}loup top global* : depuis le début`
  const body = `${s.head}${s.extra.length ? `\n\n${s.extra.join('\n')}` : ''}`
  // Texte de repli : le top 5 de la semaine, avec les noms (sans mention)
  const top = weeklyTop(chat, week, 5)
    .map((e, i) => `${['🥇', '🥈', '🥉'][i] || '▫️'} ${name(e)} — ${plural(e.wins, 'victoire')} / ${e.played}`)
    .join('\n')
  const footer = s.closed ? `Nouvelle saison ${s.closed.season.number + 1} et nouvelle semaine : les scores repartent !` : 'Nouvelle semaine : les scores repartent à zéro !'
  await sendInfoCard(chat, () => summaryCard({ rows: s.rows, subtitle: label, footer }), `${body}${top ? `\n\n${top}` : ''}${tail}`, {
    caption: body + tail,
    mentions: [...new Set(s.mentions)], // seuls le MVP et le champion de saison sont notifiés
  })
}

// Annonce les semaines échues. Retourne le nombre de résumés envoyés.
export const announceDueWeeks = async (now = Date.now()) => {
  const current = weekStart(now)
  if (now < current + WEEKLY_ANNOUNCE_HOUR * HOUR) return 0 // pas encore l’heure d’annoncer
  const week = previousWeek(now)
  // Une saison vient-elle de se terminer (nous sommes dans la 1ʳᵉ semaine de la suivante) ?
  const prevSeason = previousSeasonOf(now)
  const closing = prevSeason && seasonOf(now).week === 1 && prevSeason.end === current ? prevSeason : null
  const chats = new Set(chatsWithGames(week))
  if (closing) for (const c of chatsWithGames(closing)) chats.add(c)
  let sent = 0
  for (const chat of chats) {
    if (weekAnnounced(chat, week.start)) continue
    if (games.has(chat)) continue // partie en cours : on n’interrompt pas, nouvel essai à la prochaine vérification
    markWeekAnnounced(chat, week.start) // au plus un résumé par groupe et par semaine, même si l’envoi échoue
    const closed = closing ? closeSeason(chat, closing, now) : null
    const summary = buildSummary(chat, week, closed)
    if (!summary) continue
    await announce(chat, week, summary)
    sent++
  }
  return sent
}

// ───────── Rappel du dimanche ─────────
// Dimanche à partir de WEEKLY_REMINDER_HOUR : MVP provisoire, défis presque réussis (titres à 1-2 du but) et point sur la saison.
export const remindDueWeeks = async (now = Date.now()) => {
  const { dow, hour } = dayHourOf(now)
  if (dow !== 7 || hour < WEEKLY_REMINDER_HOUR) return 0
  const week = weekWindow(now)
  const season = seasonOf(now)
  let sent = 0
  for (const chat of chatsWithGames(week)) {
    if (weekReminded(chat, week.start)) continue
    if (games.has(chat)) continue
    markWeekReminded(chat, week.start) // un seul rappel par groupe et par semaine
    const lines = []
    const mentions = []
    const mvp = weeklyMvp(chat, week)
    if (mvp) {
      lines.push(`🏅 MVP provisoire : ${tag(mvp.jid)} — ${plural(mvp.wins, 'victoire')} / ${plural(mvp.played, 'partie')}. Encore une chance de le détrôner ce soir !`)
      mentions.push(mvp.jid)
    }
    const challenges = challengesOf(chat, week)
    if (challenges.length) {
      lines.push('🎯 *Défis presque réussis*')
      for (const c of challenges) {
        lines.push(`• ${tag(c.jid)} : plus que ${c.left} pour « ${c.label} » (${c.have}/${c.need} ${c.what})`)
        mentions.push(c.jid)
      }
    }
    if (!lines.length) continue
    if (!season.upcoming) {
      const lead = seasonStandings(chat, season, now)[0]
      if (lead) lines.push(`🏆 Saison ${season.number} — semaine ${season.week}/${season.weeks} : ${name(lead)} mène avec ${plural(lead.points, 'point')}.`)
    }
    await say(chat, `⏰ *Dimanche, ${WEEKLY_REMINDER_HOUR} h : dernière ligne droite de la semaine !*\n\n${lines.join('\n')}\n\n🎮 Une partie ? *${P}loup*`, [...new Set(mentions)])
    sent++
  }
  return sent
}

let timer = null
let running = false

export const startWeekly = () => {
  if (timer) return
  const tick = async () => {
    if (running || !isConnected()) return
    running = true
    try {
      await announceDueWeeks()
      await remindDueWeeks()
    } catch (e) {
      console.warn('[loup-garou] rendez-vous hebdomadaire impossible :', e.message)
    } finally {
      running = false
    }
  }
  tick()
  timer = setInterval(tick, 60_000)
  timer.unref?.()
}

export const stopWeekly = () => {
  if (timer) clearInterval(timer)
  timer = null
}
