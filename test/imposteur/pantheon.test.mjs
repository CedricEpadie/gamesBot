import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { groupRecords, brokenRecords } = await import('../../src/games/imposteur/storage/records.js')
const { recordsSvg } = await import('../../src/games/imposteur/render/records.js')
const balance = await import('../../src/games/imposteur/game/balance.js')
const { pickPairInfo, pairHash } = await import('../../src/games/imposteur/game/words.js')
const { pairsFor } = await import('../../src/games/imposteur/content/packs.js')
const { getDb } = await import('../../src/games/imposteur/storage/db.js')

const GRP = '120363000000000088@g.us'
const row = (num, role, won, points, extra = {}) => ({ num, jid: jid(num), name: `Joueur ${num.slice(-2)}`, role, won, points, ...extra })
const T0 = new Date(2023, 10, 14, 12).getTime()

test('équilibre : le poids d’une paire baisse avec son écart, jamais brutalement sur peu de parties', () => {
  assert.equal(balance.weightOf(0, 0), 1)
  assert.ok(balance.weightOf(3, 3) > 0.7, '3 parties : on ne juge pas')
  assert.ok(balance.weightOf(12, 12) < balance.weightOf(12, 7), 'plus déséquilibrée = plus rare')
  assert.ok(balance.weightOf(12, 5) > 0.9, 'proche de la moyenne : poids ~1')
  assert.equal(balance.weightOf(25, 25), 0.05, 'paire extrême quasi retirée')
  assert.equal(balance.weightOf(25, 0), 0.05)
  assert.ok(balance.weightOf(12, 12) >= 0.15)
})

test('équilibre : les parties alimentent pair_stats ; une paire déséquilibrée est tirée bien moins souvent', () => {
  const all = pairsFor([])
  const bad = all[0]
  const good = all.find((x) => x.id !== bad.id && x.cat === bad.cat) || all[1]
  for (let i = 0; i < 25; i++) balance.recordPair(pairHash(bad.id), 'imposteur') // 100 % de victoires de l'imposteur
  for (const x of [good, ...all.slice(2, 8).filter((y) => y.id !== bad.id && y.id !== good.id)]) for (let i = 0; i < 25; i++) balance.recordPair(pairHash(x.id), i % 5 < 2 ? 'imposteur' : 'civils') // 40 % : la norme
  const w = balance.pairWeights([pairHash(bad.id), pairHash(good.id), 'inconnue'])
  assert.equal(w.get(pairHash(bad.id)), 0.05)
  assert.ok(w.get(pairHash(good.id)) > 0.6)
  assert.equal(w.get('inconnue'), 1)
  const rep = balance.balanceReport(5)
  assert.equal(rep[0].hash, pairHash(bad.id))
  // le rapport n'invente rien pour une paire jamais jouée
  assert.ok(!rep.some((r) => r.hash === 'inconnue'))
})

test('équilibre : une partie complète enregistre sa paire, et pickPairInfo expose l’empreinte', async () => {
  const { startGame, playClues, voteFor } = await import('./helpers.mjs')
  const info = pickPairInfo('x@g.us')
  assert.ok(info.civil && info.close && info.hash)
  const before = getDb().prepare('SELECT COALESCE(SUM(games),0) AS n FROM pair_stats').get().n
  const { P, imposters } = await startGame(b, { n: 4 })
  await playClues(b)
  await voteFor(b, P, imposters[0])
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  const { G } = await import('./helpers.mjs')
  await b.send(G, imposters[0], 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 20000))
  assert.equal(getDb().prepare('SELECT COALESCE(SUM(games),0) AS n FROM pair_stats').get().n, before + 1)
  await b.send(G, P[0] || imposters[0], '/imposteur stop')
})

test('panthéon : records calculés, ex æquo cités, seuils minimum respectés', () => {
  assert.deepEqual(groupRecords(GRP), [], 'groupe sans partie')
  const A = '237611110001'
  const B = '237611110002'
  const C = '237611110003'
  scores.recordGame(GRP, 'p1', [row(A, 'civil', true, 6), row(B, 'imposteur', false, 0), row(C, 'civil', true, 6)], T0)
  scores.recordGame(GRP, 'p2', [row(A, 'civil', true, 4), row(B, 'civil', true, 4), row(C, 'imposteur', false, 0)], T0 + 3600_000)
  scores.recordGame(GRP, 'p3', [row(A, 'civil', true, 5, { right: 2 }), row(B, 'imposteur', true, 5), row(C, 'civil', false, 0), row('237611110004', 'civil', false, 0)], T0 + 7200_000)
  const rec = Object.fromEntries(groupRecords(GRP).map((r) => [r.id, r]))
  assert.equal(rec.streak.value, 3)
  assert.equal(rec.streak.holders[0].jid, jid(A))
  assert.equal(rec.game.value, 6)
  assert.equal(rec.game.holders.length, 2, 'ex æquo : A et C')
  assert.equal(rec.week.value, 15)
  assert.equal(rec.bluff.value, 4)
  assert.equal(rec.bluff.holders[0].jid, jid(B))
  assert.equal(rec.limier.value, 2)
  assert.ok(!rec.voleur, 'aucun mot volé : pas de record')
  assert.match(rec.streak.text, /3 victoires d’affilée/)
})

test('panthéon : un record battu est détecté, pas un record égalé ni un premier record', () => {
  const before = groupRecords(GRP)
  const A = '237611110001'
  scores.recordGame(GRP, 'p4', [row(A, 'civil', true, 9), row('237611110002', 'imposteur', false, 0), row('237611110003', 'civil', true, 6)], T0 + 10_800_000)
  const after = groupRecords(GRP)
  const broken = brokenRecords(before, after)
  assert.ok(broken.some((r) => r.id === 'game' && r.value === 9 && r.previous.value === 6))
  assert.ok(broken.some((r) => r.id === 'streak' && r.value === 4))
  assert.ok(!broken.some((r) => r.id === 'bluff'), 'égalé / inchangé : pas annoncé')
  assert.deepEqual(brokenRecords([], after), [], 'premiers records : jamais annoncés')
})

test('/imposteur records : image du panthéon et texte de secours ; groupe vide', async () => {
  b.mark()
  await b.send('120363000000000099@g.us', '237611110001', '/imposteur records')
  assert.ok(b.has(/panthéon est vide/))
  b.mark()
  await b.send(GRP, '237611110001', '/imposteur records')
  assert.match(b.image(/Panthéon du groupe/), /PANTHÉON/)
  assert.match(recordsSvg(groupRecords(GRP)), /Plus longue série de victoires/i)
})
