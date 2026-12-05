// Nouveautés après une mise à jour : une fois par groupe, un court résumé de ce qui a changé depuis la dernière version vue par le groupe.
// Réglage « changelog_seen » = dernière version annoncée. Un groupe qui a une partie en cours attend la fin de la partie (vérification toutes les 2 minutes).
import { config } from '../config.js'
import { appVersion } from '../core/alerts.js'
import { isConnected } from '../core/heartbeat.js'
import { getSetting, setSetting } from '../storage/settings.js'
import { knownGroups } from '../storage/scores.js'
import { getGame } from './store.js'
import { say } from '../whatsapp/messenger.js'
import { participatingGroups } from '../whatsapp/groups.js'
import { deliver, betweenGroups } from './broadcast.js'
import { isGroupAllowed } from '../core/allowed.js'
import { CHANGELOG, compareVersions } from '../content/changelog.js'

const MAX_ENTRIES = 3

// Entrées à annoncer à un groupe qui a vu `seen` (null = jamais) alors que le bot est en `current`
export const newsFor = (seen, current, log = CHANGELOG) =>
  log.filter((e) => compareVersions(e.version, current) <= 0 && (seen === null || compareVersions(e.version, seen) > 0)).slice(0, MAX_ENTRIES)

export const updateText = (entries) => {
  const many = entries.length > 1
  const body = entries.map((e) => `${many ? `*Version ${e.version.replace(/\.0$/, '')}*\n` : ''}${e.items.map((i) => `▫️ ${i}`).join('\n')}`).join('\n\n')
  return `🆕 *Nouveautés du bot !*\n\n${body}\n\n🕵️ Bonne partie ! (${config.prefix}imposteur aide : toutes les commandes)`
}

export const announceUpdates = async ({ current = appVersion(), pause = true, log = CHANGELOG } = {}) => {
  if (!config.announceUpdates || !/^\d/.test(current)) return 0
  let sent = 0
  // groupes qui ont joué + tous les groupes où le bot est présent (même sans partie terminée)
  const groups = [...new Set([...knownGroups(), ...(await participatingGroups())])].filter(isGroupAllowed)
  for (const group of groups) {
    const seen = getSetting(group, 'changelog_seen')
    if (seen !== null && compareVersions(seen, current) >= 0) continue
    const entries = newsFor(seen, current, log)
    if (!entries.length) {
      setSetting(group, 'changelog_seen', current)
      continue
    }
    if (getGame(group)) continue // partie en cours : on ne la dérange pas, on réessaie plus tard
    if (!(await deliver(group, 'nouveautés', () => say(group, updateText(entries))))) continue
    setSetting(group, 'changelog_seen', current)
    sent++
    await betweenGroups(pause) // pas de rafale sur plusieurs groupes
  }
  return sent
}

export const startUpdates = () => {
  const run = () => {
    if (!isConnected()) return
    announceUpdates().catch((e) => console.error('[imposteur] nouveautés :', e.message))
  }
  // Dès le démarrage (20 s : le temps que la connexion soit établie), puis toutes les 2 min : une partie en cours ou un envoi raté
  // ne retarde que de quelques minutes ; la requête est légère et la liste des groupes WhatsApp est mise en cache.
  const first = setTimeout(run, 20_000)
  const timer = setInterval(run, 2 * 60_000)
  first.unref?.()
  timer.unref()
  return timer
}
