// Réception d’un message WhatsApp : filtres communs, puis aiguillage vers le bon jeu.
//
//  • « /loup … », « /imposteur … » : commande du jeu correspondant (le plafond de groupes s’applique ici) ;
//  • « /jeux », « /classement » : commandes communes (commands.js) ;
//  • autre message dans un groupe : au jeu qui a une partie dans ce groupe (indices, votes par mention…) ;
//  • autre message en privé : proposé à chaque jeu (cartes de nuit, etc.) jusqu’à ce que l’un le prenne en charge.
import { normalizeMessageContent } from '@whiskeysockets/baileys'
import { core } from '../config.js'
import { isOwnEcho, say } from './messenger.js'
import { senderOf } from './identity.js'
import { isGroupAllowed } from './allowed.js'
import { admit, firstRefusal, maxGroups } from './admission.js'
import { allGames, gameByWord, activeGameIn } from './registry.js'
import { CORE_WORDS, handleCoreCommand } from './commands.js'
import { notifyAdmins } from './messenger.js'

const P = core.prefix
export const MAX_TEXT = 1000

// WhatsApp peut renvoyer des messages déjà reçus (reconnexion, resynchronisation) : un indice ou un vote ne doit pas compter deux fois.
const SEEN_TTL_MS = 10 * 60_000
const SEEN_MAX = 3000
const seen = new Map() // « chat|id » → heure de réception
export const isDuplicate = (m, now = Date.now()) => {
  const id = m.key?.id
  if (!id) return false
  const k = `${m.key.remoteJid}|${id}`
  if (seen.has(k)) return true
  seen.set(k, now)
  if (seen.size > SEEN_MAX) for (const [key, t] of seen) if (now - t > SEEN_TTL_MS || seen.size > SEEN_MAX) seen.delete(key)
  return false
}
export const _resetSeen = () => seen.clear() // pour les tests

// Plafond de groupes atteint : un seul message d’explication par groupe et par lancement, puis silence
const refuseGroup = async (chat) => {
  if (!firstRefusal(chat)) return
  await say(chat, `🚫 Je suis déjà actif dans ${maxGroups()} groupes, le maximum que ce numéro peut servir sans risque de blocage par WhatsApp. Je ne pourrai pas jouer ici pour le moment.`)
  notifyAdmins(`⚠️ Plafond de ${maxGroups()} groupes atteint : le groupe ${chat} n’est pas servi (MAX_GROUPS).`).catch(() => {})
}

// Mot de commande (après le préfixe) d’un texte, en minuscules ; null si ce n’est pas une commande
export const commandWordOf = (text) => {
  if (!text.startsWith(P)) return null
  return (text.slice(P.length).trim().split(/\s+/)[0] || '').toLowerCase()
}

export const onMessage = async (m) => {
  if (!m.message || !m.key?.remoteJid) return
  if (isDuplicate(m)) return
  const chat = m.key.remoteJid
  if (chat === 'status@broadcast' || chat.endsWith('@broadcast') || chat.endsWith('@newsletter')) return

  const c = normalizeMessageContent(m.message)
  let text = String(c?.conversation || c?.extendedTextMessage?.text || c?.imageMessage?.caption || c?.videoMessage?.caption || '').trim()
  if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) // un message démesuré n'a rien à faire dans le jeu : on le tronque
  if (m.key.fromMe && text && isOwnEcho(text)) return // textes envoyés par le bot lui-même
  const isGroup = chat.endsWith('@g.us')
  const mentioned = c?.extendedTextMessage?.contextInfo?.mentionedJid || []
  const ctx = { chat, isGroup, text, mentioned, command: false }

  // Groupe auxiliaire créé par un jeu (groupe des loups, groupe des morts) : réservé à ce jeu, jamais de commandes ni de plafond
  if (isGroup) {
    const aux = allGames().find((g) => g.ownsChat?.(chat))
    if (aux) return aux.onMessage(m, ctx)
    if (!isGroupAllowed(chat)) return // ALLOWED_GROUPS : le bot ignore les groupes non listés
  }

  const word = commandWordOf(text)
  if (word !== null) {
    const game = gameByWord(word)
    const isCore = CORE_WORDS.includes(word)
    if (!game && !isCore) return // commande inconnue : ignorée
    if (isGroup && !admit(chat)) return refuseGroup(chat) // MAX_GROUPS atteint : ce groupe n’est pas servi
    if (isCore) {
      const me = senderOf(m)
      if (!me) return
      const args = text.slice(P.length).trim().split(/\s+/).slice(1)
      return handleCoreCommand(word, { chat, isGroup, me, args })
    }
    return game.onMessage(m, { ...ctx, command: true })
  }

  if (isGroup) {
    const owner = activeGameIn(chat)
    if (owner) await owner.onMessage(m, ctx)
    return
  }
  if (!text) return
  for (const game of allGames()) if (await game.onMessage(m, ctx)) return
}
