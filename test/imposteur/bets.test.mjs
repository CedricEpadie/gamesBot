import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, startGame, playClues, voteFor, G, PL, jid } from './helpers.mjs'

const b = await boot()
const { getGame } = await import('../../src/games/imposteur/game/store.js')
const { seerRanking } = await import('../../src/games/imposteur/storage/bets.js')
const { serializeGame, deserializeGame } = await import('../../src/games/imposteur/game/persistence.js')
const S1 = PL[10]
const S2 = PL[11]

const say = async (from, text, mentions) => {
  const n = b.texts().length
  await b.send(G, from, text, mentions)
  return b.texts().slice(n).join('\n')
}

test('/imposteur pari hors partie : explication', async () => {
  b.mark()
  await b.send(G, S1, '/imposteur pari @x', [jid(PL[0])])
  assert.ok(b.has(/paris s’ouvrent/))
})

test('partie complète : paris enregistrés, résolus, classement des voyants', async () => {
  const { P, imposters } = await startGame(b, { n: 4 })
  const civil = P.find((p) => !imposters.includes(p))
  assert.ok(b.has(/Spectateurs : \*\/imposteur pari/), 'indication de pari au début des indices')
  assert.match(await say(P[0], '/imposteur pari @x', [jid(imposters[0])]), /réservés aux spectateurs/)
  assert.match(await say(S1, '/imposteur pari @x', [jid(PL[14])]), /ne joue pas cette partie/)
  assert.match(await say(S1, '/imposteur pari', []), /Pari\* : \*\/imposteur pari @joueur/)
  assert.match(await say(S1, '/imposteur pari @x', [jid(civil)]), / parie sur @/)
  assert.match(await say(S1, '/imposteur pari @x', [jid(imposters[0])]), /change son pari/) // il change d'avis
  await b.send(G, S2, '/imposteur pari @x', [jid(civil)])
  assert.equal(getGame(G).bets.size, 2)
  // le pari survit à une sauvegarde / reprise
  const back = deserializeGame(JSON.parse(JSON.stringify(serializeGame(getGame(G)))))
  assert.equal(back.bets.get(S1).target, imposters[0])
  await playClues(b)
  await voteFor(b, P, imposters[0])
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imposters[0], 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 20000))
  assert.ok(await b.waitFor(new RegExp(`Voyant.*@${S1}`), 20000), 'voyant annoncé')
  const rows = seerRanking(G)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].num, S1)
  assert.equal(rows[0].hits, 1)
  assert.equal(rows[1].hits, 0)
  await b.advance(21000)
  b.mark()
  await b.send(G, PL[5], '/imposteur voyants')
  assert.ok(b.has(new RegExp(`@${S1} — 1 bonne devinette sur 1 pari \\(100 %\\)`)))
  await b.advance(21000)
  b.mark()
  await b.send(G, PL[5], '/imposteur voyants global')
  assert.ok(b.has(/depuis le début/))
})
