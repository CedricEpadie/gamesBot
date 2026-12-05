// Revanche : on retient les joueurs de la dernière partie terminée (réglage « rematch » du groupe) pour que /revanche les rassemble en un message.
import { config } from '../config.js'
import { getSetting, setSetting } from '../storage/settings.js'
import { hasId } from './players.js'

// Appelé à la fin d'une partie : joueurs, mode, format, et imposteurs (qui ne le seront pas deux fois de suite)
export const saveRematch = (g) => {
  try {
    setSetting(
      g.key,
      'rematch',
      JSON.stringify({
        at: Date.now(),
        mode: g.mode,
        format: g.format,
        imposters: g.imposters.map((p) => p.num),
        players: g.players.map((p) => ({ num: p.num, jid: p.jid, dm: p.dm, ids: [...p.ids], name: p.name })),
      })
    )
  } catch (e) {
    console.error('[imposteur] revanche non enregistrée :', e.message)
  }
}

// Dernière partie rejouable : { mode, format, imposters, players (ids en Set) } ou null (rien, ou trop ancien)
export const loadRematch = (groupJid, now = Date.now()) => {
  const raw = getSetting(groupJid, 'rematch')
  if (!raw) return null
  try {
    const r = JSON.parse(raw)
    if (now - r.at > config.data.sessionGapHours * 3600 * 1000) return null
    return { ...r, players: r.players.map((p) => ({ ...p, ids: new Set(p.ids) })) }
  } catch {
    return null
  }
}

// Le joueur `me` faisait-il partie de cette partie ? Retourne son entrée (avec ses identifiants d'alors) ou undefined
export const findInRematch = (r, me) => r.players.find((p) => hasId(p, me.ids))
