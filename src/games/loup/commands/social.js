// 🔮 Commandes sociales : paris des spectateurs (/loup parier) et classement des voyants (/loup voyants).
import { MVP_WEEK_BONUS, P, SEASON_CARRY } from '../config.js'
import { say, sendInfoCard, sendText } from '../whatsapp/messaging.js'
import { norm, num, tag } from '../utils.js'
import { findPlayer } from '../game/players.js'
import { voyantsTop } from '../persistence/social.js'
import { lastChampion, seasonStandings } from '../persistence/seasons.js'
import { dayLabel, seasonOf, weekLabel, weekWindow } from '../periods.js'
import { textName } from '../cards/names.js'
import { podiumCard } from '../cards/endCards.js'

// « /loup parier @joueur » : un spectateur (qui ne joue pas) désigne un loup. Un seul pari, modifiable jusqu’à la fin du premier vote.
// Public (comme le vote par mention) ; la confirmation arrive en privé pour ne pas encombrer le groupe.
const parier = async ({ chat, g, me, mentioned }) => {
  if (!g || g.phase === 'lobby') return say(chat, '🔮 Aucune partie en cours : les paris s’ouvrent quand les cartes sont distribuées.')
  if (findPlayer(g, me.ids)) return say(chat, `🔮 ${tag(me.jid)}, tu joues : les paris sont réservés aux spectateurs !`, [me.jid])
  if (!g.bets) return say(chat, '🔮 Les paris ne sont pas encore ouverts : patience, les cartes sont en cours de distribution.')
  if (!g.betsOpen) return say(chat, '🔮 Les paris sont clos : ils ferment à la fin du premier vote du village.')
  const t = mentioned[0]
  const target = t && findPlayer(g, new Set([num(t)]))
  if (!target) return say(chat, `🔮 Mentionne un joueur de la partie : *${P}loup parier @joueur*`)
  if (!target.alive) return say(chat, '🔮 Ce joueur est déjà éliminé : choisis un joueur encore en vie.')
  const key = num(me.jid)
  const changed = g.bets.some((b) => b.num === key)
  g.bets = g.bets.filter((b) => b.num !== key)
  g.bets.push({ num: key, jid: me.jid, name: me.name || '', target: target.num })
  const ok = await sendText(me.dm, `🔮 Pari ${changed ? 'modifié' : 'enregistré'} : tu penses que *${textName(target)}* est un loup. Tu peux changer d’avis jusqu’à la fin du premier vote.`)
  if (!ok) await say(chat, `🔮 Pari de ${tag(me.jid)} ${changed ? 'modifié' : 'enregistré'} (je n’ai pas pu te l’écrire en privé).`, [me.jid])
}

const MEDALS = ['🥇', '🥈', '🥉']

// « /loup voyants » : bons paris de la semaine ; « voyants global » : depuis le début
const showVoyants = async ({ chat, args }) => {
  const global = args.map((a) => norm(a)).some((w) => ['global', 'globale', 'total', 'tout'].includes(w))
  const win = global ? null : weekWindow()
  const label = global ? 'depuis le début' : weekLabel(win)
  const entries = voyantsTop(chat, win, 10)
  if (!entries.length) {
    return say(chat, `🔮 Aucun pari ${global ? 'pour l’instant' : 'cette semaine'}. Spectateurs, pendant une partie : *${P}loup parier @joueur* pour désigner un loup !${global ? '' : `\n📜 *${P}loup voyants global* : depuis le début`}`)
  }
  const name = (e) => textName({ name: e.name, num: num(e.jid) }).slice(0, 24)
  const head = `🔮 *Classement des voyants* (${label}) — bons paris`
  const lines = entries.map((e, i) => `${MEDALS[i] || '▫️'} ${name(e)} — ${e.wins} bon${e.wins > 1 ? 's' : ''} pari${e.wins > 1 ? 's' : ''} / ${e.played} (${Math.round((100 * e.wins) / e.played)} %)`)
  const text = `${head}\n\n${lines.join('\n')}${global ? '' : `\n\n📜 *${P}loup voyants global* : depuis le début`}`
  // Aucune mention : ni l’image ni le texte ne notifient personne
  return sendInfoCard(chat, () => podiumCard({ entries, title: 'CLASSEMENT DES VOYANTS', subtitle: label, unit: { one: 'bon pari', many: 'bons paris', played: 'paris' } }), text, { caption: head })
}

// « /loup saison » : classement de la saison en cours (points = victoires + bonus MVP + héritage), dernier champion
const showSeason = async ({ chat }) => {
  const now = Date.now()
  const s = seasonOf(now)
  if (s.upcoming) return say(chat, `🏆 La saison 1 commence le ${dayLabel(s.start)}. Points de saison : victoires + ${MVP_WEEK_BONUS} par semaine de MVP.`)
  const label = `${dayLabel(s.start)} – ${dayLabel(s.end - 1)}`
  const champ = lastChampion(chat)
  const champLine = champ ? `\n👑 Champion de la saison ${champ.season} : ${textName({ name: champ.name, num: num(champ.jid) }).slice(0, 24)} (${champ.points} points)` : ''
  const standings = seasonStandings(chat, s, now)
  const head = `🏆 *Saison ${s.number}* — semaine ${s.week}/${s.weeks} (${label})`
  if (!standings.length) return say(chat, `${head}\nPersonne n’a encore marqué de point cette saison : lancez une partie avec *${P}loup* !${champLine}`)
  const top = standings.slice(0, 10)
  const name = (e) => textName({ name: e.name, num: num(e.jid) }).slice(0, 24)
  const detail = (e) => `${e.wins} victoire${e.wins > 1 ? 's' : ''}${e.mvps ? ` + ${e.mvps}×MVP` : ''}${e.carry ? ` + ${e.carry} d’héritage` : ''}`
  const lines = top.map((e, i) => `${MEDALS[i] || '▫️'} ${name(e)} — ${e.points} pt${e.points > 1 ? 's' : ''} (${detail(e)})`)
  const rule = `ℹ️ Points = victoires + ${MVP_WEEK_BONUS} par semaine de MVP + héritage (${Math.round(SEASON_CARRY * 100)} % des points de la saison passée).`
  const text = `${head}\n\n${lines.join('\n')}${champLine}\n\n${rule}`
  const entries = top.map((e) => ({ jid: e.jid, name: e.name, wins: e.points, played: e.played }))
  // Aucune mention : ni l’image ni le texte ne notifient personne
  return sendInfoCard(chat, () => podiumCard({ entries, title: `SAISON ${s.number}`, subtitle: `semaine ${s.week}/${s.weeks} • ${label}`, unit: { one: 'point', many: 'points', played: 'parties' } }), text, { caption: `${head}${champLine}` })
}

export const socialCommands = [
  { names: ['saison', 'season'], groupOnly: true, run: showSeason },
  { names: ['parier', 'pari', 'bet'], groupOnly: true, run: parier },
  { names: ['voyants', 'voyant'], groupOnly: true, run: showVoyants, scope: ({ args }) => (args.map((a) => norm(a)).some((w) => ['global', 'globale', 'total', 'tout'].includes(w)) ? 'g' : 'w') },
]
