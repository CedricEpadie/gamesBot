import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot } from './helpers.mjs'

await boot()
const { setRandomSource, rand, randInt, weightedSample } = await import('../../src/games/imposteur/core/random.js')
const { setupGame, setupManche } = await import('../../src/games/imposteur/game/round.js')
const { recordGame } = await import('../../src/games/imposteur/storage/scores.js')
const { pairsFor } = await import('../../src/games/imposteur/content/packs.js')
const { weightForGap } = await import('../../src/games/imposteur/game/fairness.js')

setRandomSource(null) // vrai aléa cryptographique pour ces tests statistiques

const mkPlayers = (n) => Array.from({ length: n }, (_, i) => ({ num: `2377${String(i).padStart(4, '0')}`, jid: `2377${String(i).padStart(4, '0')}@s.whatsapp.net`, name: `J${i}`, ids: new Set() }))

test('source d’aléa : bornes, uniformité et tirage pondéré sans remise', () => {
  const buckets = Array(10).fill(0)
  for (let i = 0; i < 20000; i++) {
    const r = rand()
    assert.ok(r >= 0 && r < 1)
    buckets[randInt(10)]++
  }
  for (const b of buckets) assert.ok(b > 1700 && b < 2300, `répartition uniforme (${b})`)
  const s = weightedSample(['a', 'b', 'c', 'd'], () => 1, 3)
  assert.equal(new Set(s).size, 3, 'sans doublon')
  let heavy = 0
  for (let i = 0; i < 4000; i++) if (weightedSample(['x', 'y'], (v) => (v === 'x' ? 9 : 1))[0] === 'x') heavy++
  assert.ok(heavy > 3500 && heavy < 3750, `poids respectés (${heavy}/4000 ≈ 3600)`)
  assert.ok(weightForGap(0) < weightForGap(2) && weightForGap(2) < weightForGap(6), 'plus le rôle est ancien, plus le poids monte')
})

test('imposteurs : répartition équitable sur 500 parties et peu de répétitions d’affilée', () => {
  const players = mkPlayers(8)
  const key = 'equite@g.us'
  const counts = new Map(players.map((p) => [p.num, 0]))
  let prev = null
  let repeats = 0
  const N = 500
  for (let i = 0; i < N; i++) {
    const g = { key, players, format: 'single', mode: 'classique' }
    setupGame(g)
    const imp = g.imposters[0]
    counts.set(imp.num, counts.get(imp.num) + 1)
    if (prev === imp.num) repeats++
    prev = imp.num
    recordGame(key, `g${i}`, players.map((p) => ({ num: p.num, jid: p.jid, name: p.name, role: p === imp ? 'imposteur' : 'civil', won: false, points: 0 })), 1000 + i)
  }
  const expected = N / players.length
  for (const [num, c] of counts) assert.ok(c > expected * 0.66 && c < expected * 1.34, `${num} imposteur ${c} fois (attendu ≈ ${expected})`)
  // sans correction, ~12,5 % de répétitions d’affilée
  assert.ok(repeats / N < 0.10, `répétitions d’affilée : ${((100 * repeats) / N).toFixed(1)} %`)
})

test('nouveau venu : jamais assuré d’être imposteur, jamais exclu non plus', () => {
  const players = mkPlayers(6)
  const key = 'nouveau@g.us'
  // les 5 anciens étaient tous imposteurs à la partie précédente ; le 6e n’a jamais joué ici
  recordGame(key, 'h0', players.slice(0, 5).map((p) => ({ num: p.num, jid: p.jid, name: p.name, role: 'imposteur', won: false, points: 0 })), 1)
  const counts = new Map(players.map((p) => [p.num, 0]))
  const N = 4000
  for (let i = 0; i < N; i++) {
    const g = { key, players, format: 'single' }
    setupGame(g)
    counts.set(g.imposters[0].num, counts.get(g.imposters[0].num) + 1)
  }
  const share = counts.get(players[5].num) / N
  assert.ok(share > 0.2 && share < 0.45, `le nouveau venu est imposteur dans ${(100 * share).toFixed(0)} % des cas (≈ 33 % attendu)`)
  for (const c of counts.values()) assert.ok(c > 0, 'tout le monde garde une chance')
})

test('un nouveau venu seul face à des joueurs « en retard » n’est pas écrasé non plus', () => {
  const players = mkPlayers(6)
  const key = 'retard@g.us'
  // 5 joueurs ont joué 8 parties sans jamais être imposteur (poids max) ; le 6e est neuf (poids neutre)
  for (let i = 0; i < 8; i++) recordGame(key, `r${i}`, players.slice(0, 5).map((p) => ({ num: p.num, jid: p.jid, name: p.name, role: 'civil', won: true, points: 0 })), i + 1)
  let newcomer = 0
  const N = 4000
  for (let i = 0; i < N; i++) {
    const g = { key, players, format: 'single' }
    setupGame(g)
    if (g.imposters[0] === players[5]) newcomer++
  }
  const share = newcomer / N
  assert.ok(share > 0.06 && share < 0.16, `${(100 * share).toFixed(0)} % (≈ 10 % attendu)`)
})

test('poids : bornés et neutres pour un joueur sans historique', async () => {
  const { WEIGHTS, NEUTRAL } = await import('../../src/games/imposteur/game/fairness.js')
  assert.equal(NEUTRAL, 1)
  assert.ok(Math.max(...WEIGHTS) / Math.min(...WEIGHTS) <= 5, 'rapport maximal entre deux joueurs ≤ 5')
  assert.ok(Math.min(...WEIGHTS) > 0, 'personne n’est exclu')
})

test('mots : aucune paire rejouée avant épuisement, catégories variées, mots récents évités', async () => {
  const { pickPair } = await import('../../src/games/imposteur/game/words.js')
  const key = 'mots@g.us'
  const all = pairsFor([])
  const seen = new Set()
  const cats = []
  const words = []
  for (let i = 0; i < 60; i++) {
    const [cat, civil, close] = pickPair(key)
    const id = [civil, close].sort().join('|') + '|' + cat
    assert.ok(!seen.has(id), `paire rejouée trop tôt : ${id}`)
    seen.add(id)
    cats.push(cat)
    words.push(civil)
  }
  assert.ok(all.length > 60)
  let sameCat = 0
  for (let i = 1; i < cats.length; i++) if (cats[i] === cats[i - 1]) sameCat++
  assert.equal(sameCat, 0, 'jamais deux fois de suite la même catégorie')
  assert.ok(new Set(cats).size >= 8, `au moins 8 catégories différentes (${new Set(cats).size})`)
  // le mot des civils est tiré à pile ou face parmi la paire
  const key2 = 'pf@g.us'
  const firsts = new Map()
  for (let i = 0; i < 80; i++) {
    const [, a] = pickPair(key2)
    firsts.set(a, (firsts.get(a) || 0) + 1)
  }
  assert.ok(firsts.size > 20)
})

test('ordre de parole : jamais le même premier orateur deux parties de suite', () => {
  const players = mkPlayers(6)
  const key = 'ordre@g.us'
  let prev = null
  const firstCounts = new Map()
  for (let i = 0; i < 600; i++) {
    const g = { key, players, format: 'single', mode: 'classique', eliminated: new Set() }
    setupGame(g)
    const first = g.order[0].num
    assert.notEqual(first, prev, 'même premier orateur')
    prev = first
    firstCounts.set(first, (firstCounts.get(first) || 0) + 1)
  }
  for (const c of firstCounts.values()) assert.ok(c > 60 && c < 140, `premier orateur équilibré (${c}/600)`)
})

test('mots : tous les packs ont la même chance, aucun ne revient deux parties de suite', async () => {
  const { pickPairInfo } = await import('../../src/games/imposteur/game/words.js')
  const { getPacks } = await import('../../src/games/imposteur/content/packs.js')
  const nPacks = getPacks().length
  const count = new Map()
  const N = 1400
  for (let g = 0; g < 7; g++) {
    // plusieurs groupes (historiques indépendants), 200 parties chacun
    let prev = null
    for (let i = 0; i < N / 7; i++) {
      const { pack } = pickPairInfo(`equite${g}@g.us`)
      assert.notEqual(pack, prev, 'jamais deux fois de suite le même pack')
      prev = pack
      count.set(pack, (count.get(pack) || 0) + 1)
    }
  }
  assert.equal(count.size, nPacks, 'tous les packs sortent')
  for (const [pack, n] of count) {
    const share = n / N
    assert.ok(share > 0.7 / nPacks && share < 1.3 / nPacks, `${pack} : ${(share * 100).toFixed(1)} % (attendu ≈ ${(100 / nPacks).toFixed(1)} %)`)
  }
})
