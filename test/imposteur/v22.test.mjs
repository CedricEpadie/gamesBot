import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { packDuel } = await import('../../src/games/imposteur/storage/packstats.js')
const { groupIdentity, trendOf } = await import('../../src/games/imposteur/storage/groupinfo.js')
const { groupeSvg } = await import('../../src/games/imposteur/render/groupe.js')
const { versusSvg } = await import('../../src/games/imposteur/render/versus.js')
const { returnNews } = await import('../../src/games/imposteur/game/phases/verdict.js')
const { setSetting } = await import('../../src/games/imposteur/storage/settings.js')

const GRP = '120363000000000055@g.us'
const A = '237600000021'
const B = '237600000022'
const C = '237600000023'
const row = (num, role, won, points, pack) => ({ num, jid: jid(num), name: `Joueur ${num.slice(-2)}`, role, won, points, pack })
const at = (d, h = 20) => new Date(2023, 10, d, h, 5).getTime() // novembre 2023 (horloge virtuelle : 14 novembre)
let n = 0
const game = (rows, ts) => scores.recordGame(GRP, `g${++n}`, rows, ts)

// A : 4 parties imposteur (3 victoires), B : 4 parties imposteur (1 victoire), C : 2 seulement ; A et B civils sur 2 packs
for (let i = 0; i < 4; i++) game([row(A, 'imposteur', i < 3, 5, 'foot'), row(B, 'imposteur', false, 0, 'foot'), row(C, 'civil', i >= 3, 2, 'foot')], at(1 + i))
game([row(B, 'imposteur', true, 5, 'cuisine'), row(C, 'civil', false, 0, 'cuisine')], at(5))
for (let i = 0; i < 5; i++) game([row(A, 'civil', i < 2, 3, 'cuisine'), row(B, 'civil', i >= 2, 3, 'cuisine')], at(6 + i))
// Octobre : 2 parties (tendance)
game([row(A, 'civil', true, 3, 'foot'), row(B, 'imposteur', false, 0, 'foot')], new Date(2023, 9, 10, 20).getTime())
game([row(A, 'civil', false, 0, 'foot')], new Date(2023, 9, 12, 20).getTime())

test('classement par camp : minimum de parties, tri par taux de victoire', () => {
  const imp = scores.roleRanking(GRP, 'imposteur')
  assert.deepEqual(imp.map((r) => r.num), [A, B]) // A 3/4 = 75 %, B 2/6 ≈ 33 % ; C n'a jamais été imposteur
  assert.equal(Math.round(imp[0].rate * 100), 75)
  const civ = scores.roleRanking(GRP, 'civil')
  assert.ok(civ.every((r) => r.games >= 5))
  assert.equal(scores.roleRanking(GRP, 'civil', 10, 6).some((r) => r.num === C), false, 'minimum relevé : C (5 parties) disparaît')
})

test('/imposteur top imposteur et /top civils : cartes, aucune mention', async () => {
  b.mark()
  await b.send(GRP, A, '/imposteur top imposteur')
  const m = globalThis.__sock.sent.filter((x) => x.jid === GRP && x.content.image).at(-1)
  assert.match(m.content.caption, /Meilleurs imposteurs/)
  assert.deepEqual(m.content.mentions || [], [])
  assert.match(b.image(/Meilleurs imposteurs/), /MEILLEURS IMPOSTEURS/)
  await b.advance(21000)
  b.mark()
  await b.send(GRP, A, '/imposteur top détectives')
  assert.ok(b.has(/Meilleurs détectives/))
  await b.advance(21000)
  b.mark()
  await b.send('autre@g.us', A, '/imposteur top civils')
  assert.ok(b.has(/Personne n’a encore 5 parties/))
})

test('versus : pack où l’écart est le plus grand', () => {
  const d = packDuel(GRP, A, B)
  assert.ok(d && d.pack)
  assert.notEqual(d.aRate, d.bRate)
  assert.equal(packDuel(GRP, A, C)?.pack, 'foot') // seul pack commun avec ≥ 3 parties chacun : foot (C : 4 parties)
  const svg = versusSvg({ name: 'A', games: 5, wins: 3, points: 5, asImposter: 0, impWins: 0, civGames: 5, civWins: 3 }, { name: 'B', games: 5, wins: 2, points: 5, asImposter: 0, impWins: 0, civGames: 5, civWins: 2 }, { aToB: 0, bToA: 0, together: 0, sameTeam: 0, sameTeamWins: 0, versus: 0, aWinsVs: 0, bWinsVs: 0, pack: { name: 'Foot', aRate: 70, bRate: 30 } })
  assert.match(svg, /PACK FOOT/)
})

test('/imposteur versus : ligne de pack dans le texte', async () => {
  globalThis.__renderFail = true
  await b.advance(21000)
  await b.send(GRP, A, `/imposteur versus @${B}`, [jid(B)])
  const m = globalThis.__sock.sent.filter((x) => x.jid === GRP && x.content.text && /Duel/.test(x.content.text)).at(-1)
  assert.ok(m, 'duel envoyé')
  assert.match(m.content.text, /📦 Sur .*gagne \d+ % contre \d+ %/)
  globalThis.__renderFail = false
  ;(await import('../../src/games/imposteur/render/health.js'))._reset()
})

test('hall des prestiges et tendance dans /groupe', () => {
  setSetting(GRP, `prestige:${A}`, JSON.stringify({ n: 2, base: 100, ts: at(9) }))
  setSetting(GRP, `prestige:${B}`, JSON.stringify({ n: 1, base: 100, ts: at(3) }))
  const info = groupIdentity(GRP)
  assert.deepEqual(info.hall.map((r) => [r.num, r.n]), [[A, 2], [B, 1]])
  assert.equal(info.trend.cur.label, 'novembre')
  assert.equal(info.trend.prev.label, 'octobre')
  assert.equal(info.trend.prev.games, 2)
  assert.equal(info.trend.cur.games, 10)
  assert.equal(info.trend.prev.impRate, 0)
  const svg = groupeSvg(info)
  assert.match(svg, /HALL DES PRESTIGES/)
  assert.match(svg, /TENDANCE/)
  // janvier : le mois précédent est décembre de l'année d'avant
  assert.equal(trendOf([], new Date(2024, 0, 5)).prev.label, 'décembre')
})

test('bonus de retour : absence > 14 jours et au moins 3 parties ; 2 mots maximum', () => {
  const now = Date.now()
  const pl = [A, B, C].map((num) => ({ num, jid: jid(num) }))
  const day = 86400000
  const seen = new Map([[A, { ts: now - 20 * day, games: 10 }], [B, { ts: now - 3 * day, games: 10 }], [C, { ts: now - 30 * day, games: 2 }]])
  const out = returnNews(pl, seen, now)
  assert.equal(out.length, 1)
  assert.match(out[0], /Content de te revoir .* 2 semaines sans partie/)
  assert.equal(returnNews(pl, new Map(), now).length, 0, 'première partie : rien')
})
