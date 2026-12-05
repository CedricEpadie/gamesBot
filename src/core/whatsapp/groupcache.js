// Cache des informations de groupe (membres). Sans lui, Baileys redemande les métadonnées du groupe à WhatsApp
// à CHAQUE message envoyé : c'est la première cause du signalement « rate-overlimit ».
import { core } from '../../config.js'
import { getSocket } from './socket.js'

const cache = new Map() // jid → { at, meta }
const inflight = new Map() // jid → promise (une seule demande à la fois par groupe)

export const rememberGroup = (meta) => {
  if (meta?.id) cache.set(meta.id, { at: Date.now(), meta })
}
export const forgetGroup = (jid) => cache.delete(jid)

// Métadonnées d'un groupe : le cache d'abord, sinon UNE demande à WhatsApp (qui rejette en cas d'échec).
export const groupInfo = async (jid) => {
  const hit = cache.get(jid)
  if (hit && Date.now() - hit.at < core.groupCacheTtlMs) return hit.meta
  if (inflight.has(jid)) return inflight.get(jid)
  const p = (async () => {
    const meta = await getSocket().groupMetadata(jid)
    rememberGroup(meta?.id ? meta : { ...meta, id: jid })
    return meta
  })().finally(() => inflight.delete(jid))
  inflight.set(jid, p)
  return p
}

// Branché sur Baileys (option cachedGroupMetadata) : jamais d'erreur (Baileys fera sa propre demande en cas d'échec)
export const cachedGroupMetadata = async (jid) => {
  try {
    return await groupInfo(jid)
  } catch {
    return undefined
  }
}

// Un changement de membres ou de réglages invalide la copie
export const wireGroupCache = (ev) => {
  ev.on('groups.upsert', (list) => (list || []).forEach(rememberGroup))
  ev.on('groups.update', (list) => (list || []).forEach((u) => u?.id && forgetGroup(u.id)))
  ev.on('group-participants.update', (u) => u?.id && forgetGroup(u.id))
}

export const _resetGroupCache = () => {
  cache.clear()
  inflight.clear()
}
