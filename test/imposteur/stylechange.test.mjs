import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

await boot()
const { styleNews } = await import('../../src/games/imposteur/game/stylechange.js')

const base = { games: 0, wins: 0, points: 0, asImposter: 0, impWins: 0, civGames: 0, civWins: 0, streak: 0, bestStreak: 0, rightVotes: 0, wrongVotes: 0, votes: 0, abstain: 0, talk: 0, received: 8, clues: 0, missed: 0, stolen: 0, champSeasons: 0, form: [], rank: 1, players: 3 }
const GRP = '120363000000000088@g.us'
const N = '237655550001'
const P = { num: N, jid: jid(N) }
const stats = (o) => new Map([[N, { ...base, num: N, jid: jid(N), ...o }]])

test('premier surnom annoncé une fois ; un changement trop rapide est ignoré', () => {
  assert.deepEqual(styleNews(GRP, [P], stats({ games: 4, talk: 80 })), [], 'novice : rien')
  const first = styleNews(GRP, [P], stats({ games: 8, talk: 80 }))
  assert.equal(first.length, 1)
  assert.match(first[0], /Le Bavard/)
  assert.deepEqual(styleNews(GRP, [P], stats({ games: 9, talk: 80 })), [], 'même surnom : silence')
  assert.deepEqual(styleNews(GRP, [P], stats({ games: 10, talk: 4 })), [], 'changement après 2 parties seulement : on attend')
})

test('changement annoncé avec les deux surnoms et la raison chiffrée', () => {
  const news = styleNews(GRP, [P], stats({ games: 12, talk: 4 }))
  assert.equal(news.length, 1)
  assert.match(news[0], /Le Bavard/)
  assert.match(news[0], /Le Silencieux/)
  assert.match(news[0], /\d/, 'raison chiffrée')
  assert.deepEqual(styleNews(GRP, [P], stats({ games: 13, talk: 4 })), [], 'pas de répétition')
  console.error = () => {}
})
