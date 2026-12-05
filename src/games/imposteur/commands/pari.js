// /pari : un spectateur (qui ne joue pas) parie pendant la partie, jusqu'au vote. Deux paris possibles, indépendants :
//   /pari @joueur          → qui est l'imposteur ?
//   /pari civils|imposteur → quel camp va gagner ?
// Chacun peut être changé jusqu'au vote.
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'
import { num, tag, norm } from '../core/utils.js'
import { findPlayer } from '../game/players.js'
import { persistGame } from '../game/persistence.js'

const P = config.prefix
export const BET_PHASES = ['dm', 'ready', 'clues', 'between', 'discuss']

// Camp désigné par un mot (« civils », « civil », « imposteur », « imposteurs »), ou null
export const sideOf = (words) => {
  for (const w of words) {
    const n = norm(w)
    if (/^civils?$/.test(n)) return 'civils'
    if (/^imposteurs?$/.test(n)) return 'imposteur'
  }
  return null
}

export default {
  name: 'pari',
  aliases: ['parier', 'bet'],
  async run({ chat, me, game: g, mentioned, rest }) {
    if (!g || !BET_PHASES.includes(g.phase)) return say(chat, `🔮 Les paris s’ouvrent quand une partie est lancée et se ferment au vote. Tu ne joues pas ? Tape *${P}imposteur pari @joueur* pour deviner l’imposteur, ou *${P}imposteur pari civils* / *${P}imposteur pari imposteur* pour miser sur le camp gagnant.`)
    if (findPlayer(g, me.ids)) return say(chat, `🔮 Les paris sont réservés aux spectateurs : toi, tu joues ! Ton indice est ta meilleure arme. 😉`, [me.jid])
    const key = num(me.jid)
    const jids = [...new Set(mentioned)]
    const side = jids.length ? null : sideOf(rest)

    if (side) {
      g.campBets ||= new Map()
      const had = g.campBets.get(key)
      g.campBets.set(key, { jid: me.jid, side })
      persistGame(g)
      const label = side === 'civils' ? 'les *civils*' : 'l’*imposteur*'
      return say(chat, `🎲 ${tag(me.jid)} ${had ? 'change son pari' : 'mise'} sur la victoire de ${label} ! Réponse à la fin de la partie.`, [me.jid])
    }

    if (jids.length !== 1) {
      return say(chat, `🔮 *Pari* : *${P}imposteur pari @joueur* — celui qui, selon toi, est l’imposteur.\n🎲 *${P}imposteur pari civils* ou *${P}imposteur pari imposteur* — le camp qui va gagner.\nChaque bonne devinette te fait grimper dans le classement des voyants (*${P}imposteur voyants*) et nourrit ta série « Œil de lynx ».`)
    }
    const target = findPlayer(g, [num(jids[0])])
    if (!target) return say(chat, `🔮 ${tag(jids[0])} ne joue pas cette partie : parie sur l’un des joueurs.`, [jids[0]])
    g.bets ||= new Map()
    const had = g.bets.get(key)
    g.bets.set(key, { jid: me.jid, target: target.num })
    persistGame(g)
    await say(chat, `🔮 ${tag(me.jid)} ${had ? 'change son pari' : 'parie'} sur ${tag(target.jid)} ! Réponse à la fin de la partie.`, [me.jid, target.jid])
  },
}
