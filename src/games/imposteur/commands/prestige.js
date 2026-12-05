// /prestige : à partir du niveau 20, on repart au niveau 1 et on gagne une étoile à côté de son nom (confirmation : « /prestige oui »).
import { num, tag } from '../core/utils.js'
import { playerStats } from '../storage/scores.js'
import { setSetting } from '../storage/settings.js'
import { say } from '../whatsapp/messenger.js'
import { config } from '../config.js'
import { levelOf, canPrestige, totalXp, stars, PRESTIGE_LEVEL } from '../game/levels.js'

const YES = ['oui', 'ok', 'confirmer', 'confirme', 'yes']

export default {
  name: 'prestige',
  aliases: ['prestiges'],
  async run({ chat, me, rest }) {
    const P = config.prefix
    const n = num(me.jid)
    const s = playerStats(chat, n, {})
    if (!s) return say(chat, `${tag(me.jid)} n’a pas encore terminé de partie ici.`, [me.jid])
    const lv = levelOf(s)
    if (!canPrestige(s)) {
      return say(chat, `⭐ *Prestige* : réservé aux joueurs de niveau ${PRESTIGE_LEVEL}. Tu es niveau ${lv.level} (${lv.name}), encore ${lv.left} XP pour le niveau ${lv.level + 1}.`)
    }
    const next = (s.prestige || 0) + 1
    if (!rest.some((w) => YES.includes(w.toLowerCase()))) {
      return say(chat, `⭐ ${tag(me.jid)}, tu es niveau ${lv.level}. Passer *Prestige ${next}* te ramène au niveau 1, avec ${stars(next)} à côté de ton nom pour toujours. Tes victoires, tes records et tes titres restent intacts.\nPour confirmer : *${P}imposteur prestige oui*`, [me.jid])
    }
    setSetting(chat, `prestige:${n}`, JSON.stringify({ n: next, base: totalXp(s), ts: Date.now() }))
    return say(chat, `🌟 ${tag(me.jid)} passe *Prestige ${next}* ! ${stars(next)} Retour au niveau 1… mais tout le monde sait désormais qui est la légende du groupe.`, [me.jid])
  },
}
