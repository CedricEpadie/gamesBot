import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, startGame, playClues, voteFor, G, PL, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const rel = await import('../../src/games/imposteur/storage/relations.js')
const { relationNews, stepOf, RIVALRY_STEPS } = await import('../../src/games/imposteur/game/relations.js')
const { remindWeek } = await import('../../src/games/imposteur/game/seasons.js')
const { versusSvg, compare } = await import('../../src/games/imposteur/render/versus.js')
const { getGame } = await import('../../src/games/imposteur/game/store.js')

const GRP = '120363000000000055@g.us'
const A = '237622220001'
const B = '237622220002'
const C = '237622220003'
const P = (n) => ({ num: n, jid: jid(n) })
const row = (num, role, won, points, extra = {}) => ({ num, jid: jid(num), name: `Joueur ${num.slice(-2)}`, role, won, points, ...extra })
const T0 = new Date(2023, 10, 14, 12).getTime() // mardi de la semaine du 13 novembre 2023

test('paliers : franchis une seule fois', () => {
  assert.equal(stepOf(RIVALRY_STEPS, 2), 0)
  assert.equal(stepOf(RIVALRY_STEPS, 3), 1)
  assert.equal(stepOf(RIVALRY_STEPS, 9), 2)
})

test('rivalité : annoncée au 3e vote croisé, pas avant, pas deux fois', () => {
  const play = (id, aVotesB, bVotesA) => {
    scores.recordGame(GRP, id, [row(A, 'civil', true, 3), row(B, 'civil', false, 0), row(C, 'imposteur', false, 0)], T0 + Number(id.slice(1)))
    rel.recordAccusations(GRP, id, [...(aVotesB ? [[A, B]] : []), ...(bVotesA ? [[B, A]] : [])])
  }
  const players = [P(A), P(B), P(C)]
  play('r1', true, true)
  play('r2', true, true)
  assert.deepEqual(relationNews(GRP, players, 'r2'), [], 'seulement 2 votes croisés')
  play('r3', true, true)
  const news = relationNews(GRP, players, 'r3')
  assert.equal(news.length, 1)
  assert.match(news[0], new RegExp(`@${A}`))
  assert.match(news[0], new RegExp(`@${B}`))
  assert.doesNotMatch(news[0], /imposteur/i)
  play('r4', true, true)
  assert.deepEqual(relationNews(GRP, players, 'r4'), [], 'pas de nouvelle annonce avant le palier suivant')
})

test('duo complice : annoncé au 5e succès côte à côte si le taux est bon', () => {
  const g = 'duo@g.us'
  const players = [P(A), P(B)]
  for (let i = 1; i <= 5; i++) scores.recordGame(g, `d${i}`, [row(A, 'civil', true, 3), row(B, 'civil', true, 3)], T0 + i)
  const news = relationNews(g, players, 'd5', new Set([A, B]))
  assert.equal(news.length, 1)
  assert.match(news[0], /5 parties sur 5|5 victoires sur 5|\(5\/5\)/)
  assert.deepEqual(relationNews(g, players, 'd5', new Set([A])), [], 'ils doivent avoir gagné ensemble cette fois')
})

test('face-à-face : équipe, affrontements, votes', () => {
  const g = 'h2h@g.us'
  scores.recordGame(g, 'h1', [row(A, 'civil', true, 3), row(B, 'civil', true, 3)], T0)
  scores.recordGame(g, 'h2', [row(A, 'imposteur', true, 5), row(B, 'civil', false, 0)], T0 + 1)
  scores.recordGame(g, 'h3', [row(A, 'civil', false, 0), row(B, 'imposteur', true, 5)], T0 + 2)
  scores.recordGame(g, 'h4', [row(A, 'imposteur', false, 0), row(B, 'civil', true, 3)], T0 + 3)
  const h = rel.headToHead(g, A, B)
  assert.deepEqual(h, { together: 4, sameTeam: 1, sameTeamWins: 1, versus: 3, aWinsVs: 1, bWinsVs: 2 })
  rel.recordAccusations(g, 'h2', [[A, B], [B, A], [B, A]])
  assert.deepEqual(rel.duelVotes(g, A, B), { aToB: 1, bToA: 2 })
})

test('/imposteur versus : duel avec soi-même, avec un autre joueur, et cas limites', async () => {
  const g = '120363000000000066@g.us'
  scores.recordGame(g, 'v1', [row(A, 'civil', true, 3), row(B, 'imposteur', false, 0), row(C, 'civil', true, 3)], Date.now())
  scores.recordGame(g, 'v2', [row(A, 'imposteur', true, 5), row(B, 'civil', false, 0), row(C, 'civil', false, 0)], Date.now())
  b.mark()
  await b.send(g, A, '/imposteur versus')
  assert.ok(b.has(/Duel.*versus @joueur/s), 'mode d’emploi sans mention')
  await b.advance(21000) // délai anti-spam entre deux /versus du même joueur
  b.mark()
  await b.send(g, A, '/imposteur versus @x', [jid(A)])
  assert.ok(b.has(/Se comparer à soi-même/))
  await b.advance(21000)
  b.mark()
  await b.send(g, A, '/imposteur versus @b', [jid(B)])
  assert.match(b.image(/Duel/), /DUEL/)
  assert.match(b.image(/Duel/), /FACE À FACE/)
  b.mark()
  await b.send(g, C, '/imposteur versus @a @b', [jid(A), jid(B)]) // deux joueurs, ni l'un ni l'autre n'est l'auteur
  assert.match(b.image(/Duel/), /DUEL/)
  await b.advance(21000)
  b.mark()
  await b.send(g, A, '/imposteur versus @inconnu', ['237699999999@s.whatsapp.net'])
  assert.ok(b.has(/pas encore terminé de partie/))
  await b.advance(21000)
  b.mark()
  await b.send(g, A, '/imposteur versus semaine @b', [jid(B)])
  assert.match(b.image(/Duel/), /Semaine du/)
})

test('carte de duel : le meilleur de chaque ligne est désigné, texte long contenu', () => {
  const s = (o) => ({ num: '1', name: 'X', games: 10, wins: 5, points: 20, asImposter: 3, impWins: 1, civGames: 7, civWins: 4, rightVotes: 5, wrongVotes: 5, bestStreak: 2, champSeasons: 0, form: [], ...o })
  const c = compare(s({ points: 30 }), s({ name: 'Y', points: 10 }))
  assert.equal(c.rows.find((r) => r.label === 'POINTS').win, 'a')
  assert.equal(c.rows.find((r) => r.label === 'PARTIES').win, null, 'égalité : personne')
  const svg = versusSvg(s({ name: 'Un pseudo démesurément long qui ne doit jamais déborder de sa carte', points: 30 }), s({ name: 'Y' }), { aToB: 3, bToA: 0, together: 0, sameTeam: 0, sameTeamWins: 0, versus: 0, aWinsVs: 0, bWinsVs: 0 })
  assert.match(svg, /Avantage/)
})

test('rappel du dimanche : à partir de 18 h, une fois par semaine, avec MVP provisoire', async () => {
  const g = 'rappel@g.us'
  scores.recordGame(g, 'm1', [row(A, 'civil', true, 8), row(B, 'civil', false, 2), row(C, 'imposteur', false, 0)], T0)
  scores.recordGame(g, 'm2', [row(A, 'civil', true, 6), row(B, 'civil', true, 6), row(C, 'civil', false, 0)], T0 + 1000)
  b.mark()
  assert.equal(await remindWeek(new Date(2023, 10, 19, 17, 59)), 0, 'dimanche avant 18 h')
  assert.equal(await remindWeek(new Date(2023, 10, 18, 19, 0)), 0, 'samedi')
  assert.ok((await remindWeek(new Date(2023, 10, 19, 18, 30))) >= 1)
  assert.ok(b.has(/Dernières heures de la semaine/))
  assert.ok(b.has(/MVP provisoire.*@237622220001.*14 points/s))
  assert.ok(b.has(/point.*d’avance sur @237622220002/))
  assert.equal(await remindWeek(new Date(2023, 10, 19, 21, 0)), 0, 'une seule fois')
  assert.equal(await remindWeek(new Date(2023, 10, 26, 19, 0)), 0, 'semaine suivante sans partie : rien')
})

test('/imposteur revanche : même joueurs, nouveau mot, imposteur différent ; réservé aux joueurs', async () => {
  b.mark()
  await b.send(G, PL[0], '/imposteur revanche')
  assert.ok(b.has(/Pas de partie récente/))
  const { P: players, imposters } = await startGame(b, { n: 4 })
  const before = b.count(/déjà en cours/)
  await b.send(G, players[1], '/imposteur revanche')
  assert.equal(b.count(/déjà en cours/), before + 1)
  await playClues(b)
  await voteFor(b, players, imposters[0])
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imposters[0], 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 20000))
  assert.ok(b.has(/revanche/))
  const oldWord = null
  b.mark()
  await b.send(G, PL[9], '/imposteur revanche') // pas dans la partie
  assert.ok(b.has(/réservée aux joueurs/))
  b.mark()
  await b.send(G, players[2], '/imposteur revanche')
  assert.ok(b.has(/REVANCHE/))
  await b.advance(4 * 5000 + 25000)
  const g = getGame(G)
  assert.ok(g, 'nouvelle partie lancée')
  assert.equal(g.players.length, 4)
  assert.deepEqual(g.players.map((p) => p.num).sort(), players.map((p) => `${p}`).sort())
  assert.ok(!g.imposters.some((p) => p.num === imposters[0]), 'l’imposteur de la partie précédente ne l’est pas deux fois de suite')
  assert.ok(players.every((p) => /mot|IMPOSTEUR|secret/i.test(b.dmOf(p))), 'chacun a reçu son rôle')
  assert.equal(oldWord, null)
  await b.send(G, players[0], '/imposteur stop')
})
