// Petits utilitaires du noyau (sans dépendance au jeu).
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// Durée aléatoire (ms) entre deux bornes exprimées en secondes
export const jitterMs = (minS, maxS) => Math.round((minS + Math.random() * Math.max(0, maxS - minS)) * 1000)
export const num = (jid) => String(jid || '').split('@')[0].split(':')[0]
export const clean = (jid) => {
  const [user, server] = String(jid || '').split('@')
  return `${user.split(':')[0]}@${server}`
}
const cooldowns = new Map()
// Retourne true si `id` est encore en attente ; sinon démarre le délai et retourne false.
export const onCooldown = (id, seconds, now = Date.now()) => {
  if ((cooldowns.get(id) || 0) > now) return true
  if (cooldowns.size > 1000) for (const [k, until] of cooldowns) if (until <= now) cooldowns.delete(k)
  cooldowns.set(id, now + seconds * 1000)
  return false
}
export const cooldownLeft = (id, now = Date.now()) => Math.max(0, Math.ceil(((cooldowns.get(id) || 0) - now) / 1000))
export const _resetCooldowns = () => cooldowns.clear()
