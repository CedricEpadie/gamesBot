import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, startGame, playClues, voteFor, G, PL, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { config } = await import('../../src/games/imposteur/config.js')
const lv = await import('../../src/games/imposteur/game/levels.js')
const { announceSeasonEnd } = await import('../../src/games/imposteur/game/saisons.js')
const { periodRivalry, recordAccusations } = await import('../../src/games/imposteur/storage/relations.js')
const { groupRecords } = await import('../../src/games/imposteur/storage/records.js')
const { getSetting } = await import('../../src/games/imposteur/storage/settings.js')

const row = (n, o = {}) => ({ num: n, jid: jid(n), name: `J${n}`, role: 'civil', won: false, points: 0, ...o })

// ── Niveaux ─────────────────────────────────────────────────────────────────────────────────────────
test('niveaux : seuils 25·L·(L−1), XP = 10/partie + 3/point + 5/victoire, rangs', () => {
  assert.equal(lv.levelOfXp(0), 1)
  assert.equal(lv.levelOfXp(49), 1)
  assert.equal(lv.levelOfXp(50), 2)
  assert.equal(lv.levelOfXp(149), 2)
  assert.equal(lv.levelOfXp(150), 3)
  assert.equal(lv.levelOfXp(2250), 10)
  assert.equal(lv.xpOf({ games: 4, points: 10, wins: 2 }), 40 + 30 + 10)
  assert.equal(lv.xpOf(undefined), 0)
  const l = lv.levelOf({ games: 5, points: 0, wins: 0 }) // 50 XP
  assert.equal(l.level, 2)
  assert.equal(l.left, 100)
  assert.equal(lv.rankName(1), 'Recrue')
  assert.equal(lv.rankName(5), 'Enquêteur')
  assert.equal(lv.rankName(22), 'Légende')
  const ups = lv.levelUps([{ num: 'a' }, { num: 'b' }], new Map([['a', { games: 4, points: 0, wins: 0 }]]), new Map([['a', { games: 5, points: 0, wins: 0 }], ['b', { games: 1, points: 0, wins: 0 }]]))
  assert.deepEqual(ups.map((u) => [u.p.num, u.from, u.to]), [['a', 1, 2]])
})

test('niveau gagné pendant une partie : annoncé en fin de partie, visible sur /stats', async () => {
  for (const n of PL.slice(0, 4)) for (let i = 0; i < 4; i++) scores.recordGame(G, `seed-${n}-${i}`, [row(n)], Date.now() - 10 * 86_400_000)
  const { P } = await startGame(b, { n: 4 })
  await playClues(b)
  const imp = (await import('../../src/games/imposteur/game/store.js')).getGame(G).imposters[0].num
  await voteFor(b, P, imp)
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imp, 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 30000))
  const txt = b.last(/passe \*niveau 2\*/) || ''
  assert.match(txt, /passe \*niveau 2\* — Recrue/)
  assert.ok((txt.match(/passe \*niveau/g) || []).length <= 3, 'au plus 3 annonces de niveau')
  await b.advance(21000)
  b.mark()
  await b.send(G, P[1], '/imposteur stats global')
  assert.match(b.image(/Profil de/) || '', /Niv\. \d/)
})

// ── Saisons ─────────────────────────────────────────────────────────────────────────────────────────
test('saisons : numéro, fenêtre, avancement (4 semaines, ancre le lundi 9 novembre 2026)', () => {
  const keep = config.seasons.anchor
  config.seasons.anchor = '2026-11-09'
  assert.equal(scores.seasonOf(new Date(2026, 10, 9, 8)), 1)
  assert.equal(scores.seasonOf(new Date(2026, 11, 6, 23)), 1)
  assert.equal(scores.seasonOf(new Date(2026, 11, 7, 1)), 2)
  assert.equal(scores.seasonOf(new Date(2026, 10, 8, 12)), 0)
  const w = scores.seasonWindow(1)
  assert.equal(new Date(w.since).getDate(), 9)
  assert.equal(new Date(w.until).getDate(), 7)
  assert.equal(scores.seasonLabel(1), 'du 9 novembre au 6 décembre')
  const p = scores.seasonProgress(new Date(2026, 10, 30, 12))
  assert.deepEqual([p.n, p.week, p.weeks, p.last], [1, 4, 4, true])
  assert.equal(scores.seasonProgress(new Date(2026, 10, 10)).week, 1)
  config.seasons.anchor = keep
})

test('/imposteur saison, champion, clôture annoncée une seule fois, stats à vie conservées', async () => {
  const SG = '120363000000000099@g.us'
  config.seasons.anchor = scores.weekKey(new Date(Date.now())) // la saison 1 commence cette semaine
  const t0 = Date.now()
  scores.recordGame(SG, 's1', [row('237611110001', { won: true, points: 9 }), row('237611110002', { points: 4 })], t0)
  scores.recordGame(SG, 's2', [row('237611110001', { won: true, points: 5 }), row('237611110002', { points: 6 }), row('237611110003', { points: 1 })], t0 + 1000)
  b.mark()
  await b.send(SG, '237611110002', '/imposteur saison')
  assert.match(b.last(/Saison 1/) || '', /semaine 1\/4/)
  assert.match(b.image(/Saison 1/) || '', /SAISON 1/)

  await b.advance(30 * 86_400_000) // plus de 4 semaines plus tard : la saison 1 est finie
  assert.equal(scores.seasonOf(new Date(Date.now())), 2)
  b.mark()
  assert.equal(await announceSeasonEnd(new Date(Date.now())), 2, 'groupe G (partie du test précédent) et SG')
  const msg = b.last(/Fin de la saison 1/) || ''
  assert.match(msg, /Champion de la saison/)
  assert.match(msg, /@237611110001/)
  assert.match(b.image(/Fin de la saison 1/) || '', /CLASSEMENT FINAL/)
  assert.equal(scores.seasonChampion(SG, 1).num, '237611110001')
  assert.equal(getSetting(SG, 'saison_closed'), '1')
  assert.equal(await announceSeasonEnd(new Date(Date.now())), 0, 'une seule annonce par saison')
  // les statistiques à vie et le classement général restent entiers ; le classement de la saison 2 repart de zéro
  assert.equal(scores.overallRanking(SG, 5).length, 3)
  assert.equal(scores.seasonRanking(SG, 2, 5).length, 0)
  const s = scores.playerStats(SG, '237611110001')
  assert.equal(s.games, 2)
  assert.equal(s.seasonTitles, 1)
  b.mark()
  await b.send(SG, '237611110003', '/imposteur saison')
  const out = b.last(/Saison 2/) || ''
  assert.match(out, /Champion en titre \(saison 1\) : @237611110001/)
})

// ── Résumé hebdomadaire : rivalité et records de la semaine ────────────────────────────────────────────
test('rivalité de la période et records « tels qu’ils étaient » à une date', () => {
  const RG = '120363000000000098@g.us'
  const t = Date.now()
  recordAccusations(RG, 'g1', [['a', 'b'], ['b', 'a'], ['c', 'a']], t)
  recordAccusations(RG, 'g2', [['a', 'b'], ['c', 'a']], t + 10)
  const r = periodRivalry(RG, { since: t - 1, until: t + 1000 })
  assert.deepEqual([r.a, r.b, r.aToB, r.bToA], ['a', 'b', 2, 1], 'le duo qui s’accuse dans les deux sens passe avant')
  assert.equal(periodRivalry(RG, { since: t + 5000, until: t + 6000 }), null)
  // un seul vote à sens unique : pas une rivalité
  assert.equal(periodRivalry('autre@g.us', {}), null)
  scores.recordGame(RG, 'r1', [row('a', { points: 3, won: true }), row('b', { points: 1 }), row('c')], t - 86_400_000)
  scores.recordGame(RG, 'r2', [row('a', { points: 7, won: true }), row('b', { points: 1 }), row('c')], t)
  const before = groupRecords(RG, { until: t - 1000 })
  const after = groupRecords(RG)
  assert.equal(before.find((x) => x.id === 'game').value, 3)
  assert.equal(after.find((x) => x.id === 'game').value, 7)
})
