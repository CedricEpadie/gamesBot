import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, G } from './helpers.mjs'

const b = await boot()
const health = await import('../../src/games/imposteur/render/health.js')
const { sayVisual } = await import('../../src/games/imposteur/render/svg.js')
const alerts = await import('../../src/games/imposteur/core/alerts.js')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
const show = (n) => sayVisual(G, { svg: SVG, caption: `LEGENDE ${n}`, fallback: `TEXTE ${n}` })

test('3 échecs de suite → mode dégradé : cartes texte + alerte ; essai après le délai → retour aux images', async () => {
  health._reset()
  alerts._reset()
  globalThis.__renderFail = true
  b.mark()
  for (let i = 1; i <= 3; i++) assert.equal((await show(i)).image, false)
  assert.ok(health.isDegraded())
  assert.ok(b.has(/TEXTE 3/), 'repli texte')
  // en dégradé : plus de tentative de rendu, texte direct
  globalThis.__renderFail = false
  assert.equal((await show(4)).image, false)
  assert.ok(b.has(/TEXTE 4/))
  // le délai de réessai n'est pas écoulé
  await b.advance(60_000)
  assert.equal((await show(5)).image, false)
  // après le délai : un essai réussi rétablit les images
  await b.advance(6 * 60_000)
  assert.equal((await show(6)).image, true)
  assert.ok(!health.isDegraded())
  assert.equal((await show(7)).image, true)
})

test('essai raté : on reste en dégradé et on réessaie plus tard', async () => {
  health._reset()
  globalThis.__renderFail = true
  for (let i = 0; i < 3; i++) await show(i)
  assert.ok(health.isDegraded())
  await b.advance(6 * 60_000)
  assert.equal((await show('p')).image, false) // essai raté
  assert.ok(health.isDegraded())
  globalThis.__renderFail = false
  assert.equal((await show('q')).image, false) // pas encore de nouvel essai
  await b.advance(6 * 60_000)
  assert.equal((await show('r')).image, true)
  assert.ok(!health.isDegraded())
})

test('rendus trop lents ou 50 % d’échecs : bascule ; un échec isolé ne fait rien', () => {
  health._reset()
  const t = Date.now()
  health.report(false, 10, { now: t })
  for (let i = 0; i < 5; i++) health.report(true, 50, { now: t })
  assert.ok(!health.isDegraded(), 'échec isolé toléré')
  health._reset()
  for (let i = 0; i < 3; i++) health.report(true, 25_000, { now: t })
  assert.ok(health.isDegraded(), 'trois rendus trop lents')
  health._reset()
  for (const ok of [true, false, true, false, true, false]) health.report(ok, 50, { now: t })
  assert.ok(health.isDegraded(), 'un échec sur deux')
})

test('surcharge : file trop longue → ce rendu passe en texte, répété → bascule', () => {
  health._reset()
  assert.equal(health.allow({ waiting: 50 }), false)
  assert.ok(!health.isDegraded())
  health.allow({ waiting: 50 })
  health.allow({ waiting: 50 })
  assert.ok(health.isDegraded())
  assert.match(health.healthState().reason, /surcharge/)
})

test('les rôles privés partent en texte quand les images sont en panne', async () => {
  health._reset()
  globalThis.__renderFail = true
  const { startGame } = await import('./helpers.mjs')
  const { P, imposters } = await startGame(b, { n: 4, chat: '120363000000000077@g.us' })
  assert.ok(imposters.length >= 1, 'chaque joueur a reçu son rôle')
  assert.ok(P.every((p) => b.dmOf(p)))
  globalThis.__renderFail = false
  health._reset()
})
