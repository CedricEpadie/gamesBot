import './setup.js'
process.env.COMPOSITION_RANDOM = 'false'
process.env.MAX_SECRET_GAMES = '1'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fastTimers, realWait, makeSock, groupMsg, mkPlayer } from './helpers.js'

const real = fastTimers(200)
const { setSock } = await import('../../src/games/loup/whatsapp/socket.js')
const { onMessage } = await import('../../src/games/loup/handlers/messages.js')
const { loadNameAssets, loadEmoji } = await import('../../src/games/loup/cards/assets.js')
const { games } = await import('../../src/games/loup/state.js')
const { composition } = await import('../../src/games/loup/game/roles.js')
const { createWolfGroup } = await import('../../src/games/loup/game/wolfGroup.js')
const { syncDeadGroup } = await import('../../src/games/loup/game/deadGroup.js')
const { slotCount, _resetSlots } = await import('../../src/core/slots.js')
loadNameAssets()
loadEmoji()

test('composition : le Nécromancien n’existe que si la partie a ses groupes secrets', () => {
  assert.ok(composition(10, { random: false }).includes('necromancien'), 'par défaut : présent dès 8 joueurs')
  assert.ok(!composition(10, { random: false, necro: false }).includes('necromancien'))
  assert.ok(!composition(14, { random: true, necro: false }).includes('necromancien'))
})

test('mode léger : pas de groupe des loups ni de groupe des morts', async () => {
  const creations = []
  const io = makeSock({ async groupCreate(n) { creations.push(n); return { id: 'x@g.us' } } })
  setSock(io.sock)
  const players = [mkPlayer(1, 'loup'), mkPlayer(2, 'loup'), mkPlayer(3, 'villageois', false), mkPlayer(4), mkPlayer(5), mkPlayer(6)]
  const light = { key: 'a@g.us', players, prompts: new Map(), ticks: [], phase: 'day', secret: false }
  await createWolfGroup(light)
  await syncDeadGroup(light)
  assert.equal(creations.length, 0, 'aucun groupe créé')
  assert.equal(light.wolfGroup, undefined)
  assert.equal(light.deadGroup, undefined)
  const full = { ...light, key: 'b@g.us', secret: true }
  await createWolfGroup(full)
  assert.equal(creations.length, 1, 'avec des groupes secrets : le groupe des loups est créé')
})

test('deux parties en même temps, un seul emplacement : la seconde se joue en mode léger, et libère l’emplacement à sa fin', { timeout: 60000 }, async () => {
  _resetSlots()
  const created = []
  const io = makeSock({
    async groupCreate(name) { created.push(name); return { id: `g${created.length}@g.us` } },
    async groupMetadata() { return { participants: [{ id: '1@s.whatsapp.net', admin: 'admin' }] } },
  })
  setSock(io.sock)
  const A = 'partieA@g.us'
  const B = 'partieB@g.us'
  const open = async (chat, base) => {
    await onMessage(groupMsg(chat, base, '/loup'))
    for (let i = 1; i < 8; i++) await onMessage(groupMsg(chat, base + i, '/loup join'))
    await onMessage(groupMsg(chat, base, '/loup go'))
  }
  await open(A, 100)
  await open(B, 200)
  for (let t = 0; t < 400 && !(games.get(A)?.players.every((p) => p.role) && games.get(B)?.players.every((p) => p.role)); t++) await realWait(real, 50)
  assert.equal(games.get(A).secret, true, 'la première partie a l’emplacement de groupes secrets')
  assert.equal(games.get(B).secret, false, 'la seconde est en mode léger')
  assert.ok(!games.get(B).players.some((p) => p.role === 'necromancien'), 'pas de Nécromancien en mode léger')
  assert.equal(slotCount('secret'), 1)
  assert.ok(io.events.some((e) => e.to === B && /mode léger/i.test(e.text || '')), 'le groupe est prévenu')
  assert.ok(!io.events.some((e) => e.to === A && /mode léger/i.test(e.text || '')))
  // fin de la première partie : l’emplacement est libéré
  const { abort } = await import('../../src/games/loup/game/lifecycle.js')
  await abort(games.get(A))
  assert.equal(slotCount('secret'), 0 + (games.get(B)?.secret ? 1 : 0))
  await abort(games.get(B))
  assert.equal(slotCount('secret'), 0)
})
