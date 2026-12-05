// Tirage des paires de mots, le plus varié possible :
//  • jamais une paire déjà jouée dans le groupe tant que toutes n’ont pas servi (mémoire persistante, survit aux redémarrages) ;
//  • on tire d’abord une catégorie au hasard (et non une paire parmi toutes : les grosses catégories ne dominent pas),
//    en évitant les 3 dernières catégories jouées ;
//  • on évite les mots déjà vus dans les dernières parties (un même mot peut figurer dans plusieurs paires) ;
//  • quel mot va aux civils et lequel à l’imposteur (mode « proche ») est tiré à pile ou face.
import crypto from 'node:crypto'
import { pairsFor } from '../content/packs.js'
import { getSetting, setSetting } from '../storage/settings.js'
import { norm, pick } from '../core/utils.js'
import { randInt, weightedSample } from '../core/random.js'
import { pairWeights } from './balance.js'

const RECENT_CATEGORIES = 3
const RECENT_PACKS = 2 // un même pack ne revient pas deux parties de suite
const RECENT_WORDS = 14
const USED_MAX = 5000

const memory = new Map() // repli si la base est indisponible : `${groupe}|${clé}` → tableau

const load = (key, name) => {
  try {
    const v = JSON.parse(getSetting(key, name, '[]'))
    return Array.isArray(v) ? v : []
  } catch {
    return memory.get(`${key}|${name}`) || []
  }
}
const save = (key, name, list) => {
  memory.set(`${key}|${name}`, list)
  try {
    setSetting(key, name, JSON.stringify(list))
  } catch {
    /* mémoire seulement */
  }
}

// Packs activés pour ce groupe (liste vide = tous)
export const activePackIds = (key) => {
  try {
    return String(getSetting(key, 'packs', '')).split(',').filter(Boolean)
  } catch {
    return []
  }
}

export const pairHash = (id) => crypto.createHash('sha1').update(id).digest('base64url').slice(0, 8)
const packOf = (x) => x.id.split('|')[0]
const groupOf = (x) => x.id.slice(0, x.id.length - x.a.length - 1) // « pack|catégorie »

// Tire une paire : { cat, civil (mot des civils), close (mot proche de l’imposteur, mode « proche »), hash (empreinte pour les statistiques) }
// Dans la catégorie tirée, les paires qui avantagent trop souvent un camp sont tirées moins souvent (balance.js).
export const pickPairInfo = (key) => {
  const all = pairsFor(activePackIds(key))
  let used = new Set(load(key, 'used_pairs'))
  let pool = all.filter((x) => !used.has(pairHash(x.id)))
  if (!pool.length) {
    used = new Set() // toutes les paires ont servi : on repart de zéro
    pool = all
  }

  // mots déjà vus récemment
  const recentWords = load(key, 'recent_words')
  const fresh = pool.filter((x) => !recentWords.includes(norm(x.a)) && !recentWords.includes(norm(x.b)))
  if (fresh.length) pool = fresh

  // Pack d'abord (tous les packs ont la même chance, quel que soit leur nombre de catégories ou de paires, hors les 2 derniers
  // packs joués), puis catégorie du pack (hors les dernières jouées), puis paire dans la catégorie.
  const recentPacks = load(key, 'recent_packs')
  const packs = [...new Set(pool.map(packOf))]
  const packWindow = Math.min(RECENT_PACKS, packs.length - 1)
  const packAvoid = packWindow > 0 ? recentPacks.slice(-packWindow) : []
  const packChoices = packs.filter((p) => !packAvoid.includes(p))
  const pack = pick(packChoices.length ? packChoices : packs)
  const recentCats = load(key, 'recent_cats')
  const groups = [...new Set(pool.filter((x) => packOf(x) === pack).map(groupOf))]
  const window = Math.min(RECENT_CATEGORIES, groups.length - 1)
  const avoid = window > 0 ? recentCats.slice(-window) : []
  const candidates = groups.filter((g) => !avoid.includes(g))
  const group = pick(candidates.length ? candidates : groups)
  const inGroup = pool.filter((x) => groupOf(x) === group)
  const weights = pairWeights(inGroup.map((x) => pairHash(x.id)))
  const [chosen] = weightedSample(inGroup, (x) => weights.get(pairHash(x.id)) ?? 1, 1)

  used.add(pairHash(chosen.id))
  save(key, 'used_pairs', [...used].slice(-USED_MAX))
  save(key, 'recent_packs', [...recentPacks, pack].slice(-RECENT_PACKS))
  save(key, 'recent_cats', [...recentCats, group].slice(-RECENT_CATEGORIES))
  save(key, 'recent_words', [...recentWords, norm(chosen.a), norm(chosen.b)].slice(-RECENT_WORDS))

  const flip = randInt(2) === 0
  return { cat: chosen.cat, civil: flip ? chosen.a : chosen.b, close: flip ? chosen.b : chosen.a, hash: pairHash(chosen.id), pack: chosen.id.split('|')[0] }
}

// Retourne [catégorie, mot des civils, mot proche pour l’imposteur (mode « proche »)]
export const pickPair = (key) => {
  const p = pickPairInfo(key)
  return [p.cat, p.civil, p.close]
}
