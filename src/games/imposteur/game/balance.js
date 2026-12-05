// Équilibre des paires de mots : certaines paires donnent presque toujours la victoire aux civils (mots trop évidents)
// ou à l'imposteur (mots trop vagues). Chaque partie terminée alimente la table `pair_stats` (tous groupes confondus : plus de données).
//
// Le bot ne supprime jamais une paire : il la tire MOINS souvent quand elle s'écarte du taux de victoire moyen de l'imposteur.
//   taux lissé = (victoires de l'imposteur + K × taux moyen) / (parties + K)     → peu de parties : proche de la moyenne, pas de jugement hâtif
//   poids      = 1 − 3 × |écart|, borné entre 0,15 et 1                          → écart de 10 points : poids 0,7 ; de 25 points : poids 0,25
//   paire extrême (≥ 20 parties, écart ≥ 25 points) : poids 0,05 (quasi retirée)
import { getDb } from '../storage/db.js'

const K = 16
const MIN_FOR_BASE = 30 // en dessous, on suppose 40 % de victoires de l'imposteur (partie type à 1 imposteur sur 5-6 joueurs)
const DEFAULT_BASE = 0.4
export const MIN_GAMES_FOR_REPORT = 8

const safe = (fn, fallback) => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

// Taux moyen de victoire de l'imposteur, toutes paires confondues
export const baseRate = () =>
  safe(() => {
    const r = getDb().prepare('SELECT COALESCE(SUM(games), 0) AS g, COALESCE(SUM(imp_wins), 0) AS w FROM pair_stats').get()
    return r.g >= MIN_FOR_BASE ? r.w / r.g : DEFAULT_BASE
  }, DEFAULT_BASE)

// Poids de tirage d'une paire à partir de ses statistiques
export const weightOf = (games, impWins, base = DEFAULT_BASE) => {
  if (!games) return 1
  const smooth = (impWins + K * base) / (games + K)
  const gap = Math.abs(smooth - base)
  if (games >= 20 && Math.abs(impWins / games - base) >= 0.25) return 0.05
  return Math.max(0.15, Math.min(1, 1 - 3 * gap))
}

// Poids d'une liste de paires (empreintes) : Map empreinte → poids
export const pairWeights = (hashes) => {
  const out = new Map()
  if (!hashes.length) return out
  safe(() => {
    const base = baseRate()
    const get = getDb().prepare('SELECT games, imp_wins AS w FROM pair_stats WHERE pair = ?')
    for (const h of hashes) {
      const r = get.get(h)
      out.set(h, r ? weightOf(r.games, r.w, base) : 1)
    }
  }, null)
  return out
}

// Enregistre l'issue d'une partie pour sa paire (winner = 'civils' | 'imposteur')
export const recordPair = (hash, winner) => {
  if (!hash) return
  safe(
    () =>
      getDb()
        .prepare('INSERT INTO pair_stats (pair, games, imp_wins) VALUES (?, 1, ?) ON CONFLICT(pair) DO UPDATE SET games = games + 1, imp_wins = imp_wins + excluded.imp_wins')
        .run(hash, winner === 'imposteur' ? 1 : 0),
    null
  )
}

// Rapport : les paires les plus déséquilibrées [{ hash, games, impWins, rate, weight }] (au moins MIN_GAMES_FOR_REPORT parties)
export const balanceReport = (limit = 15) =>
  safe(() => {
    const base = baseRate()
    return getDb()
      .prepare('SELECT pair AS hash, games, imp_wins AS impWins FROM pair_stats WHERE games >= ?')
      .all(MIN_GAMES_FOR_REPORT)
      .map((r) => ({ ...r, rate: r.impWins / r.games, weight: weightOf(r.games, r.impWins, base), base }))
      .sort((a, b) => Math.abs(b.rate - base) - Math.abs(a.rate - base))
      .slice(0, limit)
  }, [])
