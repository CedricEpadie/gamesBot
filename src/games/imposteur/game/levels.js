// Niveaux et progression : chaque partie rapporte de l'expérience (XP), même quand on perd.
//   XP = 10 par partie jouée + 3 par point marqué + 5 par victoire        (calculé depuis l'historique, rien de plus à stocker)
//   Le niveau L demande 25 × L × (L − 1) XP : niveau 2 = 50, niveau 3 = 150, niveau 5 = 500, niveau 10 = 2 250.
// Les statistiques `s` sont celles d'un groupe depuis le début (groupStats) : le niveau est propre à chaque groupe.
export const XP_PER_GAME = 10
export const XP_PER_POINT = 3
export const XP_PER_WIN = 5

export const xpOf = (s) => Math.max(0, (s?.games || 0) * XP_PER_GAME + (s?.points || 0) * XP_PER_POINT + (s?.wins || 0) * XP_PER_WIN - (s?.xpBase || 0))
export const xpForLevel = (level) => 25 * level * (level - 1)
export const levelOfXp = (xp) => Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * Math.max(0, xp)) / 25)) / 2))

// Rangs : un nom par palier de niveaux
const RANKS = [
  { from: 1, name: 'Recrue' },
  { from: 5, name: 'Enquêteur' },
  { from: 10, name: 'Inspecteur' },
  { from: 15, name: 'Commissaire' },
  { from: 20, name: 'Légende' },
]
export const rankName = (level) => RANKS.filter((r) => level >= r.from).pop().name

// { xp, level, name, floor (XP du niveau), next (XP du niveau suivant), pct (0-1 dans le niveau), left (XP restants) }
export const levelOf = (s) => {
  const xp = xpOf(s)
  const level = levelOfXp(xp)
  const floor = xpForLevel(level)
  const next = xpForLevel(level + 1)
  return { xp, level, name: rankName(level), floor, next, pct: (xp - floor) / (next - floor), left: next - xp }
}

// Niveaux gagnés pendant une partie : [{ p, from, to, name }] (before / after = groupStats avant et après l'enregistrement)
export const levelUps = (players, before, after) => {
  const out = []
  for (const p of players) {
    const a = after.get(p.num)
    if (!a) continue
    const from = levelOf(before.get(p.num)).level
    const to = levelOf(a).level
    if (to > from) out.push({ p, from, to, name: rankName(to) })
  }
  return out.sort((x, y) => y.to - x.to)
}

// Prestige : à partir du niveau 20, on repart au niveau 1 (XP de départ = XP total du moment) avec une étoile de plus.
export const PRESTIGE_LEVEL = 20
export const canPrestige = (s) => levelOf(s).level >= PRESTIGE_LEVEL
export const totalXp = (s) => (s?.games || 0) * XP_PER_GAME + (s?.points || 0) * XP_PER_POINT + (s?.wins || 0) * XP_PER_WIN
export const stars = (n) => (n > 0 ? (n <= 3 ? '⭐'.repeat(n) : `⭐×${n}`) : '')
export const prestigeLabel = (n) => (n > 0 ? `Prestige ${n}` : '')
