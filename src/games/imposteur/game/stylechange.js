// Annonce des changements de style : le premier surnom (« baptême »), puis chaque vrai changement, avec la raison chiffrée.
// Pour éviter le yo-yo, un changement n'est annoncé que si le joueur a joué au moins MIN_GAMES_BETWEEN parties depuis la dernière annonce
// et si le nouveau style dépasse nettement l'ancien (de plus de 20 %).
import { getSetting, setSetting } from '../storage/settings.js'
import { styleOf } from './style.js'
import { withPeers } from '../storage/scores.js'
import { pick, tag } from '../core/utils.js'

export const MIN_GAMES_BETWEEN = 3
export const MARGIN = 1.2
const MAX_PER_GAME = 2

const CHANGES = [
  (t, a, b, why) => `🔄 ${t} passe de *${a}* à *${b}* — ${why}. On ne le reconnaît plus !`,
  (t, a, b, why) => `🎭 Changement de style : ${t}, jadis *${a}*, devient *${b}* (${why}). Le groupe prend des notes.`,
  (t, a, b, why) => `🦋 Métamorphose ! ${t} n’est plus *${a}* mais *${b}* — ${why}.`,
  (t, a, b, why) => `📈 ${t} a changé de peau : *${a}* ➜ *${b}*. Les chiffres parlent : ${why}.`,
]
const BAPTISMS = [
  (t, b, why) => `🏷️ ${t} est désormais *${b}* — ${why}.`,
  (t, b, why) => `🏷️ Le groupe a tranché : ${t} sera *${b}* (${why}).`,
]

const read = (group, n) => {
  try {
    return JSON.parse(getSetting(group, `style:${n}`) || 'null')
  } catch {
    return null
  }
}

// Lignes d'actualité pour les joueurs de la partie, à partir des stats complètes `after` (groupStats après enregistrement).
export const styleNews = (group, players, after) => {
  const changes = []
  const baptisms = []
  for (const p of players) {
    const now = withPeers(after, p.num)
    if (!now) continue
    const st = styleOf(now)
    if (st.novice || !st.all?.length) continue
    const top = st.all[0]
    const rec = read(group, p.num)
    const save = () => setSetting(group, `style:${p.num}`, JSON.stringify({ nick: top.nick, games: now.games }))
    if (!rec) {
      baptisms.push(pick(BAPTISMS)(tag(p.jid), top.nick, top.why))
      save()
      continue
    }
    if (rec.nick === top.nick) continue
    if (now.games - rec.games < MIN_GAMES_BETWEEN) continue
    const old = st.all.find((x) => x.nick === rec.nick)
    if (old && top.rank < old.rank * MARGIN) continue
    changes.push(pick(CHANGES)(tag(p.jid), rec.nick, top.nick, top.why))
    save()
  }
  return [...changes, ...baptisms].slice(0, MAX_PER_GAME)
}
