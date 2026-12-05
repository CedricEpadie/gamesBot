// Le socket Baileys courant (remplacé à chaque reconnexion) et sa FAÇADE protégée.
//
//  • getSocket() : le vrai socket. À utiliser avec paced() (voir outbound.js) ou pour des lectures/événements.
//  • sock        : la façade. Mêmes méthodes que le vrai socket, mais chaque ÉCRITURE passe par la file d'envoi
//                  (écarts aléatoires, pause sur rate-limit) et chaque opération de GROUPE par les quotas stricts.
//                  C'est ce que le Loup-Garou utilise : il n'a donc aucun moyen de contourner la cadence anti-bannissement.
import { paced, governGroupOp, rememberSent } from './outbound.js'
import { forgetGroup, groupInfo } from './groupcache.js'

let real = null
export const setSocket = (s) => {
  real = s
}
export const getSocket = () => real

const need = () => {
  if (!real) throw new Error('WhatsApp non connecté')
  return real
}

// Opérations de groupe soumises aux quotas : nom → 'create' | 'op'
const STRUCTURAL = { groupCreate: 'create', groupParticipantsUpdate: 'op', groupInviteCode: 'op', groupLeave: 'op' }
// Autres écritures : simplement espacées par la file d'envoi
const WRITES = new Set(['groupSettingUpdate', 'chatModify', 'updateProfilePicture', 'updateBlockStatus'])

const chatOf = (name, args) => (name === 'groupCreate' ? 'new-group' : typeof args[0] === 'string' ? args[0] : args[1] || 'misc')

export const sock = new Proxy(
  {},
  {
    get(_, name) {
      if (typeof name !== 'string') return undefined
      if (name === 'sendMessage') {
        return (jid, content, opts) =>
          paced(jid, () => need().sendMessage(jid, content, opts)).then((sent) => {
            rememberSent(sent)
            return sent
          })
      }
      if (name === 'groupMetadata') return (jid) => groupInfo(jid) // lecture : cache (invalidé à chaque changement de membres)
      if (name in STRUCTURAL) {
        return async (...args) => {
          await governGroupOp(STRUCTURAL[name])
          const out = await paced(chatOf(name, args), () => need()[name](...args))
          if (name !== 'groupCreate') forgetGroup(args[0]) // les membres ou les réglages viennent de changer
          return out
        }
      }
      if (WRITES.has(name)) {
        return async (...args) => {
          const out = await paced(chatOf(name, args), () => need()[name](...args))
          if (name === 'groupSettingUpdate') forgetGroup(args[0])
          return out
        }
      }
      const v = real?.[name]
      return typeof v === 'function' ? v.bind(real) : v
    },
  }
)
