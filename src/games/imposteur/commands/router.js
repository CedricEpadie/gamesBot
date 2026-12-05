// Analyse une commande « /imposteur … » (ou « /imp … ») et l’aiguille vers la bonne sous-commande.
// Toutes les commandes du jeu se tapent sous le nom du jeu : /imposteur top, /imposteur stats, /imposteur join…
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'
import { checkCooldown } from '../core/cooldown.js'
import { isAdmin } from '../core/admin.js'
import { num, tag } from '../core/utils.js'
import { getGame } from '../game/store.js'
import { hasId } from '../game/players.js'
import { resolveMode } from '../game/modes/index.js'
import { openCommand, bySubcommand } from './index.js'

const P = config.prefix
export const WORDS = ['imposteur', 'imp']

export const handleCommand = async (chat, isGroup, me, text, mentioned = []) => {
  const body = text.slice(P.length).trim()
  const [cmdRaw, ...args] = body.split(/\s+/)
  if (!WORDS.includes((cmdRaw || '').toLowerCase())) return // pas pour ce jeu : ignoré

  // « /imposteur <word> ... »
  const word = (args[0] || '').toLowerCase()
  const rest = args.slice(1).map((a) => a.toLowerCase())
  const raw = body.replace(/^\S+\s*\S*\s*/, '') // arguments tels que tapés (casse conservée)
  const command = bySubcommand.get(word)

  const game = getGame(chat)
  const ctx = { chat, isGroup, me, word, rest, raw, mentioned, game, isStarter: !!game && hasId(game.starter, me.ids) }

  // Anti-spam : un délai par joueur et par commande pour celles qui fabriquent une image (admins dispensés)
  const cooldown = command && config.cooldowns[command.name]
  if (cooldown && !isAdmin(me)) {
    const c = checkCooldown(`${chat}|${num(me.jid)}|${command.name}`, cooldown)
    if (!c.ok) return c.warn ? say(chat, `⏳ ${tag(me.jid)}, doucement : *${P}imposteur ${command.name}* sera de nouveau disponible dans ${c.wait} s.`, [me.jid]) : undefined
  }

  if (command && command.groupOnly === false) return command.run(ctx) // utilisable aussi en privé

  if (!isGroup) {
    return say(chat, `🕵️ Ce jeu se joue dans un groupe. Ici, tape *${P}imposteur mot* pour retrouver ton rôle.`)
  }

  if (command) return command.run(ctx)

  // Pas de sous-commande, ou un nom de mode : ouverture d’une partie
  if (!word || resolveMode(word)) return openCommand.run(ctx)

  return say(chat, `Commande inconnue. Tape *${P}imposteur aide* pour la liste des commandes et *${P}imposteur regles* pour les règles.`)
}
