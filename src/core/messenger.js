// Envoi de messages dans un chat (groupe ou privé), toujours via la file d'envoi (outbound.js).
import { core } from '../config.js'
import { getSocket } from './whatsapp/socket.js'
import { sleep, onCooldown } from './utils.js'
import { paced, rememberSent } from './whatsapp/outbound.js'

const sentTexts = [] // derniers textes envoyés par le bot (évite de les prendre pour des commandes ou des indices)

// Mémorise un texte envoyé par le bot (son écho ne sera pas traité comme un message de joueur)
export const rememberOwn = (text) => {
  if (!text) return
  sentTexts.push(text)
  if (sentTexts.length > 60) sentTexts.shift()
}
// Vrai si ce texte vient d’être envoyé par le bot lui-même (écho d’un message sortant)
export const isOwnEcho = (text) => sentTexts.includes(text)

export const say = async (chat, text, mentions = []) => {
  rememberOwn(text)
  try {
    const sent = await paced(chat, () => getSocket().sendMessage(chat, { text, mentions }))
    rememberSent(sent)
    return sent
  } catch (e) {
    console.error('[bot] envoi impossible :', e.message)
    return null
  }
}

// Envoie une image avec légende ; retourne null en cas d’échec (l’appelant peut alors envoyer un texte)
export const sayImage = async (chat, image, caption, mentions = []) => {
  rememberOwn(caption)
  try {
    const sent = await paced(chat, () => getSocket().sendMessage(chat, { image, mimetype: 'image/jpeg', caption, mentions }))
    rememberSent(sent)
    return sent
  } catch (e) {
    console.error('[bot] envoi de l’image impossible :', e.message)
    return null
  }
}

// Message privé aux admins du bot (ADMIN_NUMBERS) : incidents techniques qui ne regardent pas le groupe. Sans effet si aucun admin n’est défini.
// Avec `key`, une même alerte n’est envoyée qu’une fois toutes les 5 minutes.
export const notifyAdmins = async (text, { key = null } = {}) => {
  console.warn(`[bot] ALERTE : ${text}`)
  if (!core.admins.length || !getSocket()) return false
  if (key && onCooldown(`admin-alert:${key}`, 300)) return false
  let sent = false
  for (const n of core.admins) {
    try {
      const dm = `${n}@s.whatsapp.net`
      rememberSent(await paced(dm, () => getSocket().sendMessage(dm, { text })))
      sent = true
    } catch (e) {
      console.warn(`[bot] alerte non envoyée à ${n} :`, e.message)
    }
  }
  return sent
}

export const editMsg = async (chat, sent, text, mentions = []) => {
  if (!sent?.key) return
  try {
    await paced(chat, () => getSocket().sendMessage(chat, { text, edit: sent.key, mentions }))
  } catch {
    /* l’édition est un plus : on ignore les erreurs */
  }
}

export const typing = async (chat, ms) => {
  try {
    const sock = getSocket()
    await sock.sendPresenceUpdate('composing', chat)
    await sleep(ms)
    await sock.sendPresenceUpdate('paused', chat)
  } catch {}
}
