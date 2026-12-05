// Groupes où le bot est présent (liste WhatsApp), mémorisée 10 minutes. Vide si WhatsApp ne répond pas.
// Les groupes auxiliaires créés par un jeu (groupe des loups, groupe des morts) ne comptent pas dans le plafond MAX_GROUPS.
import { getSocket } from './socket.js'
import { isGroupAllowed } from '../allowed.js'
import { rememberGroup } from './groupcache.js'
import { syncPresent } from '../admission.js'
import { isAuxChat } from '../registry.js'

let cache = { at: 0, list: [] }

export const participatingGroups = async () => {
  if (Date.now() - cache.at < 10 * 60_000 && cache.list.length) return cache.list
  try {
    const all = await getSocket().groupFetchAllParticipating?.()
    const list = Object.keys(all || {}).filter((j) => j.endsWith('@g.us') && isGroupAllowed(j) && !isAuxChat(j))
    for (const j of Object.keys(all || {})) rememberGroup({ ...all[j], id: j })
    syncPresent(list)
    cache = { at: Date.now(), list }
    return list
  } catch (e) {
    console.warn('[bot] liste des groupes indisponible :', e.message)
    return cache.list
  }
}
export const _resetGroups = () => {
  cache = { at: 0, list: [] }
}
