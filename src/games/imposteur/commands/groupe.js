// /groupe : carte d'identité du groupe (parties, taux de victoire de l'imposteur, jour et heure favoris, pack favori, style dominant).
// Ne mentionne personne. Le panthéon des records individuels reste dans /records.
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'
import { sayVisual } from '../render/svg.js'
import { groupeSvg, hourText } from '../render/groupe.js'
import { groupIdentity } from '../storage/groupinfo.js'
import { cleanName } from '../game/players.js'
import { stars } from '../game/levels.js'
import { count } from '../game/wording.js'

export default {
  name: 'groupe',
  aliases: ['group', 'identite', 'identité'],
  async run({ chat }) {
    const P = config.prefix
    const info = groupIdentity(chat)
    if (!info) return say(chat, `🪪 Pas encore de partie terminée ici : lancez-en une avec *${P}imposteur* pour créer l’identité du groupe.`)
    const lines = [
      `🎮 ${count(info.games, 'partie jouée', 'parties jouées')} • ${count(info.players, 'joueur')}`,
      `🥷 Imposteur : ${info.impRate} % de victoires`,
      info.day && `📅 Jour favori : ${info.day.name} (${info.day.share} % des parties)`,
      info.hour && `🕘 Heure favorite : ${hourText(info.hour.from)} (${info.hour.share} % des parties)`,
      info.pack && `📦 Pack favori : ${info.pack.name} (${count(info.pack.games, 'partie')})`,
      info.style && `🎭 Style dominant : ${info.style.nickname} (${count(info.style.players, 'joueur')})`,
      info.trend && (info.trend.cur.games || info.trend.prev.games) && `📈 ${info.trend.cur.label} : ${count(info.trend.cur.games, 'partie')} (${info.trend.prev.label} : ${info.trend.prev.games})${info.trend.cur.impRate !== null && info.trend.prev.impRate !== null ? ` • imposteur ${info.trend.cur.impRate} % (${info.trend.prev.impRate} %)` : ''}`,
      info.hall?.length && `⭐ Hall des prestiges : ${info.hall.map((r) => `${stars(r.n)} ${cleanName(r.name) || `+${r.num}`}`).join(', ')}`,
    ].filter(Boolean)
    await sayVisual(chat, {
      svg: () => groupeSvg(info),
      caption: `🪪 *Carte d’identité du groupe*\n${P}imposteur records : le panthéon • ${P}imposteur top : le classement • ${P}imposteur stats : ton profil`,
      fallback: `🪪 *Carte d’identité du groupe*\n\n${lines.join('\n')}`,
    })
  },
}
