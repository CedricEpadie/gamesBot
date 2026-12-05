// Commandes communes à tous les jeux : /jeux (menu) et /classement (classement général).
// Tout le reste se tape sous le nom du jeu : /loup …, /imposteur ….
import { core } from '../config.js'
import { say } from './messenger.js'
import { onCooldown, cooldownLeft } from './utils.js'
import { allGames, activeGameIn, totalGames } from './registry.js'
import { generalStandings, generalText } from './general.js'
import { isBotAdmin } from './identity.js'
import { servedCount, maxGroups } from './admission.js'
import { groupOpsUsage } from './whatsapp/outbound.js'
import { slotCount } from './slots.js'
import { isConnected } from './heartbeat.js'

const P = core.prefix
export const CORE_WORDS = ['jeux', 'jeu', 'games', 'classement', 'general']

export const menuText = () => {
  const games = allGames()
  const lines = games.map((g) => `${g.emoji} *${g.label}* — ${g.help?.() || ''}\n    ▶️ *${P}${g.words[0]}* • ❓ *${P}${g.words[0]} aide*`)
  return (
    `🎮 *LES JEUX DU BOT*\n\n${lines.join('\n\n')}\n\n` +
    `🏆 Classement général (tous jeux) : *${P}classement* (cette semaine) • *${P}classement global*\n` +
    (core.oneGamePerGroup ? `ℹ️ Une seule partie à la fois par groupe.` : '')
  ).trim()
}

const statusText = () => {
  const usage = groupOpsUsage()
  const q = core.groupOps
  const lim = (n) => (n > 0 ? String(n) : '∞')
  return (
    `🛠️ *ÉTAT DU BOT*\n` +
    `• Connexion : ${isConnected() ? '✅ connecté' : '❌ déconnecté'}\n` +
    `• Groupes servis : ${servedCount() ?? '—'} / ${maxGroups() || '∞'}\n` +
    `• Parties en cours : ${totalGames()} (${allGames().map((g) => `${g.emoji} ${g.gamesCount?.() || 0}`).join(' • ')})\n` +
    `• Groupes secrets : ${slotCount('secret')} / ${lim(q.maxSecretGames)} partie(s) simultanée(s)\n` +
    `• Groupes créés (24 h) : ${usage.creationsToday} / ${lim(q.createPerDay)}\n` +
    `• Opérations de groupe (1 h) : ${usage.opsLastHour} / ${lim(q.opsPerHour)}`
  )
}

// Retourne true si la commande a été traitée
export const handleCoreCommand = async (word, { chat, isGroup, me, args }) => {
  if (word === 'classement' || word === 'general') {
    if (!isGroup) return say(chat, `🏆 Le classement général se consulte dans un groupe : *${P}classement*.`)
    const key = `general:${chat}:${[...(me?.ids || [])][0]}`
    if (onCooldown(key, 30)) {
      if (!onCooldown(`${key}:notice`, 30)) await say(chat, `⏳ Doucement ! Patiente encore *${cooldownLeft(key)} s* avant de refaire *${P}classement*.`)
      return true
    }
    const global = args.some((a) => ['global', 'total', 'tout', 'depuis'].includes(a.toLowerCase()))
    const rows = await generalStandings(chat, { global })
    return say(chat, generalText(rows, { global, prefix: P }))
  }
  // /jeux, /jeu, /games
  if (args[0] && ['etat', 'état', 'statut', 'status'].includes(args[0].toLowerCase()) && isBotAdmin(me, core.admins)) return say(chat, statusText())
  const busy = isGroup ? activeGameIn(chat) : null
  return say(chat, `${menuText()}${busy ? `\n\n${busy.emoji} En cours ici : *${busy.label}*` : ''}`)
}
