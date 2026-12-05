// /top : classement de la SEMAINE en cours (le lundi, tout repart de zéro) ; « /top global » : classement depuis le début.
// Aucune mention : ni le groupe entier, ni les joueurs classés (les membres s'en plaignaient). Les noms sont écrits en clair.
import { say } from '../whatsapp/messenger.js'
import { sayVisual } from '../render/svg.js'
import { rankingSvg } from '../render/ranking.js'
import { activeTheme, greeting } from '../render/seasonal.js'
import { config } from '../config.js'
import { count } from '../game/wording.js'
import { cleanName } from '../game/players.js'
import { overallRanking, weekRanking, roleRanking, ROLE_MIN_GAMES, weekKey, weekLabel } from '../storage/scores.js'

const MEDALS = ['🥇', '🥈', '🥉']
export const GLOBAL_WORDS = ['global', 'general', 'général', 'tout', 'all', 'total', 'depuis']
const nameOf = (r) => `${r.prestige > 0 ? '★ ' : ''}${cleanName(r.name) || `+${r.num}`}`
const lines = (rows) => rows.map((r, i) => `${MEDALS[i] || '▫️'} ${nameOf(r)} — ${count(r.points, 'pt')} • ${count(r.wins, 'victoire')} / ${count(r.games, 'partie')}`)

export const ROLE_WORDS = { imposteur: 'imposteur', imposteurs: 'imposteur', imposter: 'imposteur', civil: 'civil', civils: 'civil', detective: 'civil', détective: 'civil', detectives: 'civil', détectives: 'civil' }
const ROLE_TEXT = {
  imposteur: { title: 'MEILLEURS IMPOSTEURS', head: '🥷 *Meilleurs imposteurs*', sub: 'Taux de victoire en imposteur', what: 'imposteur' },
  civil: { title: 'MEILLEURS DÉTECTIVES', head: '🕵️ *Meilleurs détectives*', sub: 'Taux de victoire en civil', what: 'civil' },
}
const roleRows = (rows) => rows.map((r) => ({ ...r, big: `${Math.round(r.rate * 100)} %`, unit: 'victoires', line2: `${r.wins} / ${r.games}`, line3: r.games > 1 ? 'parties' : 'partie' }))

export default {
  name: 'top',
  async run({ chat, rest }) {
    const P = config.prefix
    const global = rest.some((w) => GLOBAL_WORDS.includes(w))
    const role = rest.map((w) => ROLE_WORDS[w.toLowerCase()]).find(Boolean)
    if (role) {
      const T = ROLE_TEXT[role]
      const rr = roleRows(roleRanking(chat, role, 10))
      const min = ROLE_MIN_GAMES[role]
      if (!rr.length) return say(chat, `${T.head}\nPersonne n’a encore ${min} parties en tant que ${T.what} dans ce groupe. Continuez à jouer ! 🕵️`)
      return sayVisual(chat, {
        svg: () => rankingSvg(rr, { title: T.title, subtitle: `${T.sub} • depuis le début` }),
        caption: `${T.head} (depuis le début, au moins ${min} parties)\n${P}imposteur top : la semaine • ${P}imposteur top ${role === 'civil' ? 'imposteur' : 'civils'} : l’autre camp`,
        fallback: `${T.head} (depuis le début, au moins ${min} parties)\n\n${rr.map((r, i) => `${MEDALS[i] || '▫️'} ${nameOf(r)} — ${r.big} • ${r.wins}/${r.games}`).join('\n')}`,
      })
    }
    const key = weekKey()
    const label = weekLabel(key)
    const rows = global ? overallRanking(chat, 10) : weekRanking(chat, key, 10)

    if (!rows.length) {
      if (!global && overallRanking(chat, 1).length) {
        return say(chat, `🆕 *Semaine ${label}* : personne n’a encore marqué cette semaine. Lancez une partie ! 🕵️\n(classement depuis le début : *${P}imposteur top global*)`)
      }
      return say(chat, 'Aucun point pour l’instant. Lancez une partie ! 🕵️')
    }
    const head = global ? '🌍 *Classement depuis le début*' : `🏆 *Classement de la semaine* (${label})`
    const theme = activeTheme()
    await sayVisual(chat, {
      svg: () => rankingSvg(rows, global ? { title: 'CLASSEMENT GÉNÉRAL', subtitle: 'Depuis le début' } : { title: 'CLASSEMENT DE LA SEMAINE', subtitle: label }),
      caption: `${theme ? `${greeting(theme)}\n` : ''}${head}\n${global ? `${P}imposteur top : la semaine en cours` : `${P}imposteur top global : depuis le début`} • ${P}imposteur stats : ton profil • ${P}imposteur : rejouer`,
      fallback: `${head}\n\n${lines(rows).join('\n')}`,
    })
  },
}
