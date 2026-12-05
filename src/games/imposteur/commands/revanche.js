// /revanche : relance tout de suite une partie avec les mêmes joueurs que la dernière partie terminée (nouveau mot, autres imposteurs).
// Réservé aux joueurs de cette partie, dans les heures qui suivent.
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'
import { createGame } from '../game/store.js'
import { beginGame } from '../game/phases/index.js'
import { jidsOf, listOf } from '../game/players.js'
import { loadRematch, findInRematch } from '../game/rematch.js'
import { canStartGame } from '../../../core/registry.js'
import { getMode, DEFAULT_MODE } from '../game/modes/index.js'

const P = config.prefix
const { minPlayers, maxPlayers } = config.game

export default {
  name: 'revanche',
  aliases: ['rejouer', 'rematch'],
  async run({ chat, me, game: g }) {
    if (g) {
      return say(chat, g.phase === 'lobby' ? `⏳ Une partie attend déjà des joueurs : *${P}imposteur join* pour la rejoindre.` : '⚠️ Une partie est déjà en cours dans ce groupe.')
    }
    if (!(await canStartGame(chat, 'imposteur', say))) return // mise à jour en cours, ou une partie d’un autre jeu occupe le groupe
    const r = loadRematch(chat)
    if (!r) return say(chat, `🔁 Pas de partie récente à rejouer ici. Lance une nouvelle partie avec *${P}imposteur*.`)
    const starter = findInRematch(r, me)
    if (!starter) return say(chat, `🔁 La revanche est réservée aux joueurs de la dernière partie. Ouvre une nouvelle partie avec *${P}imposteur*.`)
    if (r.players.length < minPlayers || r.players.length > maxPlayers) return say(chat, `🔁 Il faut entre ${minPlayers} et ${maxPlayers} joueurs : ouvre une nouvelle partie avec *${P}imposteur*.`)

    const mode = getMode(r.mode) || getMode(DEFAULT_MODE)
    const game = createGame({ key: chat, mode: mode.id, starter })
    game.players = [starter, ...r.players.filter((p) => p !== starter)]
    game.format = r.format === 'rounds' ? 'rounds' : 'single'
    game.avoid = new Set(r.imposters) // les imposteurs de la partie précédente ne le seront pas deux fois de suite (si possible)
    await say(
      chat,
      `🔁 *REVANCHE !* Mêmes joueurs, nouveau mot, nouveaux rôles.\n🎮 Mode : ${mode.label} • format *${game.format === 'rounds' ? 2 : 1}*\n👥 ${game.players.length} joueurs : ${listOf(game)}`,
      jidsOf(game)
    )
    return beginGame(chat, true)
  },
}
