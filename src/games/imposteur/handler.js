// Réception des messages destinés à L’Imposteur (le noyau a déjà filtré : doublons, écho du bot, groupes autorisés, plafond de groupes).
import { senderOf } from './whatsapp/identity.js'
import { handleCommand } from './commands/router.js'
import { handleGameText } from './game/phases/index.js'
import { getGame } from './game/store.js'

// Retourne true si le message a été pris en charge
export const onMessage = async (m, { chat, isGroup, text, mentioned, command }) => {
  if (!text) return false
  const me = senderOf(m)
  if (!me) return false
  if (command) {
    await handleCommand(chat, isGroup, me, text, mentioned)
    return true
  }
  if (isGroup) {
    await handleGameText(chat, me, text, mentioned, getGame(chat))
    return true
  }
  return false
}
