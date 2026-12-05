import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, startGame, playClues, currentTurn, PL, G, jid } from './helpers.mjs'

const b = await boot()
const { getGame, removeGame } = await import('../../src/games/imposteur/game/store.js')
const { resumeGames, prepareShutdown, watchConnection, freezeGames, whereText } = await import('../../src/games/imposteur/game/resume.js')
const { setConnected } = await import('../../src/games/imposteur/core/heartbeat.js')
const { setFrozen, isFrozen } = await import('../../src/games/imposteur/game/lifecycle.js')
const { loadGameStates } = await import('../../src/games/imposteur/storage/games.js')
const { serializeGame } = await import('../../src/games/imposteur/game/persistence.js')

watchConnection()

test('arrêt propre : le groupe est prévenu, le temps restant est enregistré, la reprise rend tout le temps', async () => {
  await startGame(b, { n: 4 })
  await playClues(b)
  await b.advance(20000) // 20 s de débat écoulées sur 60
  b.mark()
  assert.equal(await prepareShutdown(500), 1)
  assert.ok(b.has(/Mise à jour du bot/))
  const saved = loadGameStates().find((s) => s.key === G)
  assert.equal(saved.state.phase, 'discuss')
  assert.ok(saved.state.left >= 38 && saved.state.left <= 41, `temps restant enregistré (${saved.state.left})`)
  assert.equal(saved.state.pauseReason, 'maintenance')

  // nouveau processus : plus de gel, plus de minuteries, 5 minutes de maintenance passent
  b.crash()
  removeGame(G)
  setFrozen(false)
  await b.advance(300000)
  b.mark()
  assert.equal(await resumeGames(), 1)
  assert.ok(b.has(/Je reviens de maintenance.*le débat continue/s))
  const g = getGame(G)
  assert.equal(g.phase, 'discuss')
  await b.advance(35000)
  assert.equal(getGame(G).phase, 'discuss', 'il restait ~40 s : la maintenance ne compte pas')
  await b.advance(10000)
  assert.equal(getGame(G).phase, 'vote')
  await b.send(G, PL[0], '/imposteur stop')
})

test('coupure WhatsApp : micro-coupure sans effet, vraie coupure = pause puis reprise avec le temps restant', async () => {
  const { P } = await startGame(b, { n: 4 })
  const who = currentTurn(b)
  const g = getGame(G)
  const idx = g.turnIdx

  // micro-coupure (5 s) : rien ne se passe
  b.mark()
  setConnected(false)
  await b.advance(3000)
  setConnected(true)
  assert.ok(!isFrozen())
  assert.ok(!b.has(/Connexion rétablie/))

  // vraie coupure : gel après 10 s, 10 minutes de panne
  setConnected(false)
  await b.advance(11000)
  assert.ok(isFrozen(), 'parties gelées')
  await b.advance(600000)
  assert.equal(getGame(G).turnIdx, idx, 'personne n’a été sauté ni éjecté pendant la panne')
  assert.equal(getGame(G).phase, 'clues')
  b.mark()
  setConnected(true)
  await b.advance(100)
  assert.ok(!isFrozen())
  const msg = b.last(/Connexion rétablie/) || ''
  assert.match(msg, /tour 1\/\d/)
  assert.match(b.last(/Reprise/) || '', new RegExp(`@${who}.*\\(\\d+ s restantes\\)`, 's'))
  // le joueur peut encore donner son indice
  await b.send(G, who, 'zèbre')
  await b.advance(1500) // la confirmation part avec l’annonce du joueur suivant
  assert.ok(b.has(/zèbre/i))
  assert.ok(getGame(G).turnIdx > idx)
  await b.send(G, PL[0], '/imposteur stop')
})

test('gel : le temps de la phase est conservé, whereText décrit l’étape', async () => {
  await startGame(b, { n: 4 })
  await playClues(b)
  const g = getGame(G)
  assert.match(whereText(g), /débat/)
  freezeGames('connexion')
  assert.ok(g.pausedLeft >= 55)
  assert.equal(serializeGame(g).left, g.pausedLeft)
  setFrozen(false)
  setConnected(false)
  setConnected(true)
  await b.send(G, PL[0], '/imposteur stop')
})
