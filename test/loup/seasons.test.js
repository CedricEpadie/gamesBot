import './setup.js'
process.env.TIMEZONE = 'Africa/Douala'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkPlayer } from './helpers.js'

const S = await import('../../src/games/loup/persistence/stats.js')
const SE = await import('../../src/games/loup/persistence/seasons.js')
const I = await import('../../src/games/loup/persistence/insights.js')
const R = await import('../../src/games/loup/persistence/recap.js')
const P = await import('../../src/games/loup/periods.js')
const { titleProgress } = await import('../../src/games/loup/titles.js')
const { getDb } = await import('../../src/games/loup/persistence/db.js')

// Saison 1 : lundi 30 nov. 2026 00:00 → lundi 28 déc. 2026 00:00 (heure locale, UTC+1) ; 4 semaines
const s1 = P.seasonWindow(0)
const weeks = P.seasonWeeks(s1)
const at = (w, k) => weeks[w].start + (k + 1) * 3_600_000
const as = (i, role, alive = true) => ({ ...mkPlayer(i), role, alive })
const game = (chat, players, winner, when, votes = []) => {
  const by = Object.fromEntries(players.map((p) => [p.jid, p]))
  return S.recordGame({ key: chat, nightNo: 2, players, voteLog: votes.map(([n, a, b]) => ({ night: n, voter: by[a.jid], target: by[b.jid] })) }, winner, { endedAt: when })
}
const a = (r = 'villageois', al = true) => as(1, r, al)
const b = (r = 'villageois', al = true) => as(2, r, al)
const c = (r = 'villageois', al = true) => as(3, r, al)

test('périodes : saison 1 = 4 semaines du 30 nov. au 27 déc., semaine en cours et saison précédente', () => {
  assert.equal(s1.number, 1)
  assert.equal(weeks.length, 4)
  assert.equal(weeks.at(-1).end, s1.end)
  const mid = P.seasonOf(weeks[2].start + 1000)
  assert.deepEqual([mid.number, mid.week, mid.weeks, mid.upcoming], [1, 3, 4, false])
  const next = P.seasonOf(s1.end)
  assert.deepEqual([next.number, next.week, next.start], [2, 1, s1.end])
  assert.equal(P.previousSeasonOf(s1.end).number, 1)
  assert.equal(P.previousSeasonOf(s1.start + 1), null, 'pas de saison avant la première')
})

test('classement de saison : victoires + bonus MVP des semaines terminées + héritage', () => {
  const chat = 'season1@g.us'
  // semaine 1 : a gagne 2/2 (MVP), b 0/2 • semaine 2 : b gagne 3/3 (MVP), a 0/3, c joue une partie
  game(chat, [a('villageois'), b('loup', false), c()], 'village', at(0, 1))
  game(chat, [a('villageois'), b('loup', false), c()], 'village', at(0, 2))
  for (let k = 0; k < 3; k++) game(chat, [a('loup', false), b('villageois'), c('garde', false)], 'village', at(1, k))
  const now = weeks[2].start + 10_000 // nous sommes dans la semaine 3
  const st = SE.seasonStandings(chat, s1, now)
  const by = Object.fromEntries(st.map((e) => [e.jid, e]))
  assert.deepEqual([by[a().jid].wins, by[a().jid].mvps, by[a().jid].points], [2, 1, 2 + 3])
  assert.deepEqual([by[b().jid].wins, by[b().jid].mvps, by[b().jid].points], [3, 1, 3 + 3])
  assert.equal(st[0].jid, b().jid, 'b : 6 points devant a : 5')
  // la semaine en cours ne donne pas de bonus (MVP provisoire) ; une semaine terminée oui
  game(chat, [c(), a('loup', false), b('loup', false)], 'village', at(2, 1))
  game(chat, [c(), a('loup', false), b('loup', false)], 'village', at(2, 2))
  const during = SE.seasonStandings(chat, s1, weeks[2].start + 10 * 3_600_000)
  assert.equal(during.find((e) => e.jid === c().jid).mvps, 0, 'semaine 3 pas terminée')
  const after = SE.seasonStandings(chat, s1, weeks[3].start + 1000)
  assert.equal(after.find((e) => e.jid === c().jid).mvps, 1, 'semaine 3 terminée : c est MVP')
  assert.deepEqual(SE.seasonStandings('vide@g.us', s1), [])
})

test('clôture : champion (minimum de parties), héritage de 20 %, une seule fois ; titre « Champion de saison »', () => {
  const chat = 'season2@g.us'
  // a joue 5 parties dans la saison (4 victoires) ; b n'en joue que 2 (2 victoires) : b ne peut pas être champion
  for (let k = 0; k < 4; k++) game(chat, [a('villageois'), c('loup', false)], 'village', at(k % 4, 1 + k))
  game(chat, [a('loup'), c('villageois', false)], 'village', at(3, 8)) // a perd cette partie
  for (let k = 0; k < 2; k++) game(chat, [b('villageois'), c('loup', false)], 'village', at(0, 20 + k))
  const closed = SE.closeSeason(chat, s1, s1.end)
  assert.ok(closed)
  assert.equal(closed.champion.jid, a().jid)
  assert.equal(closed.champion.played, 5)
  assert.ok(closed.standings.some((e) => e.jid === b().jid && e.played === 2))
  assert.equal(SE.closeSeason(chat, s1, s1.end), null, 'une saison ne se clôt qu’une fois')
  assert.equal(SE.lastChampion(chat).jid, a().jid)
  assert.equal(SE.championCount(chat, a().num), 1)
  assert.equal(SE.championCount(chat, b().num), 0)

  // héritage : floor(20 % des points) ; la saison 2 démarre avec (0 partie jouée)
  const s2 = P.seasonWindow(1)
  const st2 = SE.seasonStandings(chat, s2, s2.start + 1000)
  const pa = closed.standings.find((e) => e.jid === a().jid).points
  assert.equal(st2.find((e) => e.jid === a().jid).carry, Math.floor(pa * 0.2))
  assert.equal(st2.find((e) => e.jid === a().jid).played, 0)
  assert.equal(SE.seasonChampion(st2), null, 'sans partie jouée dans la saison : pas de champion (héritage seul)')
  // titre
  const t = I.titleStats(chat, a().num)
  assert.equal(t.champion, 1)
  assert.ok(titleProgress(t).earned.some((x) => x.id === 'champion'))
  assert.equal(I.titleStats(chat, b().num).champion, 0)
})

test('rivalité de la semaine : paire qui s’accuse dans les deux sens (au moins 2 votes chacun)', () => {
  const chat = 'recap1@g.us'
  const w = weeks[0]
  for (let k = 0; k < 2; k++) game(chat, [a(), b(), c()], 'village', at(0, k), [[1, a(), b()], [1, b(), a()], [1, c(), a()]])
  const r = R.rivalryOfWeek(chat, w)
  assert.deepEqual([r.a.jid, r.b.jid, r.ab, r.ba].sort(), [a().jid, b().jid, 2, 2].sort())
  assert.equal(R.rivalryOfWeek(chat, weeks[1]), null, 'aucun vote cette semaine-là')
  // un seul vote dans un sens ne fait pas une rivalité
  const chat2 = 'recap2@g.us'
  game(chat2, [a(), b()], 'village', at(0, 1), [[1, a(), b()], [1, a(), b()], [1, b(), a()]])
  assert.equal(R.rivalryOfWeek(chat2, w), null)
})

test('records battus : seulement ce qui dépasse tout ce qui précède la semaine', () => {
  const chat = 'recap3@g.us'
  // semaine 1 : a gagne 3 fois d'affilée (série 3, score 3)
  for (let k = 0; k < 3; k++) game(chat, [a(), c('loup', false)], 'village', at(0, k))
  const w1 = R.recordsBroken(chat, weeks[0]).map((r) => r.title)
  assert.ok(w1.includes('Nouveau record : plus longue série'))
  assert.ok(w1.includes('Nouveau record : plus gros score'))
  // semaine 2 : a gagne 2 fois (série 5 au total) : la série bat le record, pas le score hebdomadaire (2 < 3)
  for (let k = 0; k < 2; k++) game(chat, [a(), c('loup', false)], 'village', at(1, k))
  const w2 = R.recordsBroken(chat, weeks[1])
  assert.deepEqual(w2.map((r) => r.title), ['Nouveau record : plus longue série'])
  assert.equal(w2[0].value, '5 d’affilée')
  assert.equal(w2[0].holder.jid, a().jid)
  // semaine 3 : rien de neuf
  game(chat, [a('loup', false), c()], 'village', at(2, 1))
  assert.deepEqual(R.recordsBroken(chat, weeks[2]), [])
})

test('records battus : bluff d’un loup gagnant, plus longue partie', () => {
  const chat = 'recap4@g.us'
  const L = as(7, 'loup')
  const V1 = as(8, 'villageois', false)
  const V2 = as(9, 'villageois', false)
  const votes = [[1, V1, L], [1, V2, L], [2, V1, L]] // 3 votes contre le loup, qui gagne quand même
  S.recordGame({ key: chat, nightNo: 4, players: [L, V1, V2], voteLog: votes.map(([n, x, y]) => ({ night: n, voter: x, target: y })) }, 'loups', { endedAt: at(0, 1) })
  const titles = R.recordsBroken(chat, weeks[0]).map((r) => r.title)
  assert.ok(titles.includes('Nouveau record : plus grand bluff'))
  assert.ok(titles.includes('Nouveau record : plus longue partie'))
  assert.deepEqual(R.recordsBroken(chat, weeks[1]), [])
})

test('défis presque réussis : titres à 1 ou 2 du but, parmi les joueurs de la semaine', () => {
  const chat = 'recap5@g.us'
  game(chat, [a(), b(), c()], 'village', at(0, 1))
  getDb().prepare('UPDATE players SET wins_wolf = 4 WHERE chat = ? AND jid = ?').run(chat, a().jid) // « Menteur né » : 4/5
  getDb().prepare('UPDATE players SET wins_wolf = 3 WHERE chat = ? AND jid = ?').run(chat, b().jid) // 3/5 : plus que 2
  getDb().prepare('UPDATE players SET wins_wolf = 1 WHERE chat = ? AND jid = ?').run(chat, c().jid) // 1/5 : trop loin
  const ch = R.challengesOf(chat, weeks[0])
  const by = Object.fromEntries(ch.map((x) => [x.jid, x]))
  assert.deepEqual([by[a().jid].left, by[a().jid].label], [1, 'Menteur né'])
  assert.equal(by[b().jid].left, 2)
  assert.ok(!by[c().jid], 'trop loin du but')
  assert.equal(ch[0].jid, a().jid, 'le plus proche d’abord')
  assert.deepEqual(R.challengesOf(chat, weeks[1]), [], 'personne n’a joué cette semaine-là')
})
