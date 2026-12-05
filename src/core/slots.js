// Emplacements limités : « au plus N propriétaires en même temps » pour une ressource donnée.
// Sert à limiter les parties qui ont le droit de créer des groupes secrets (MAX_SECRET_GAMES) : au-delà, la partie se joue
// en « mode léger » (votes des loups par cartes privées, pas de groupe des morts).
const slots = new Map() // nom → Set(propriétaires)

// Prend un emplacement. max = 0 : aucun emplacement (fonction désactivée). force : reprise d’une partie qui en avait déjà un.
export const acquireSlot = (name, owner, max, { force = false } = {}) => {
  if (!slots.has(name)) slots.set(name, new Set())
  const s = slots.get(name)
  if (s.has(owner)) return true
  if (!force && s.size >= max) return false
  s.add(owner)
  return true
}
export const releaseSlot = (name, owner) => slots.get(name)?.delete(owner)
export const slotCount = (name) => slots.get(name)?.size ?? 0
export const _resetSlots = () => slots.clear()
