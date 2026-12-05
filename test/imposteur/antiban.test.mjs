import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot } from './helpers.mjs'

const b = await boot({ env: { SEND_GAP_MIN_MS: '600', SEND_GAP_MAX_MS: '1300', SEND_CHAT_GAP_MS: '1000', MAX_GROUPS: '2' } })
const { say } = await import('../../src/games/imposteur/whatsapp/messenger.js')
const { paced, _resetOutbound, getMessage, rememberSent, isRateLimited } = await import('../../src/games/imposteur/whatsapp/outbound.js')
const { cachedGroupMetadata, forgetGroup, _resetGroupCache } = await import('../../src/games/imposteur/whatsapp/groupcache.js')
const { reconnectPlan } = await import('../../src/games/imposteur/whatsapp/session.js')
const { syncPresent, _resetAdmission } = await import('../../src/games/imposteur/core/admission.js')

const A = '120363000000000901@g.us'
const B2 = '120363000000000902@g.us'
const C = '120363000000000903@g.us'

test('cadence : six messages simultanés partent un par un, jamais en rafale', async () => {
  _resetOutbound()
  b.mark()
  const stamps = []
  const orig = b.sock.sendMessage
  b.sock.sendMessage = async (j, c) => {
    stamps.push(Date.now())
    return orig(j, c)
  }
  const all = Promise.all(Array.from({ length: 6 }, (_, i) => say(`1203630000000009${i}0@g.us`, `m${i}`)))
  await b.advance(100)
  assert.ok(stamps.length <= 1, 'pas de rafale au départ')
  await b.advance(20_000)
  await all
  b.sock.sendMessage = orig
  assert.equal(stamps.length, 6)
  for (let i = 1; i < stamps.length; i++) assert.ok(stamps[i] - stamps[i - 1] >= 600, `écart ${stamps[i] - stamps[i - 1]} ms`)
})

test('cadence : deux messages vers le même chat sont espacés d’au moins 1 s', async () => {
  _resetOutbound()
  const stamps = []
  const p = [paced(A, async () => stamps.push(Date.now())), paced(A, async () => stamps.push(Date.now()))]
  await b.advance(10_000)
  await Promise.all(p)
  assert.ok(stamps[1] - stamps[0] >= 1000)
})

test('limite WhatsApp (rate-overlimit) : tous les envois sont suspendus puis reprennent', async () => {
  _resetOutbound()
  assert.ok(isRateLimited(new Error('rate-overlimit')))
  assert.ok(!isRateLimited(new Error('not-acceptable')))
  await assert.rejects(paced(A, async () => { throw new Error('rate-overlimit') }))
  const at = Date.now()
  let ranAt = 0
  const p = paced(B2, async () => { ranAt = Date.now() })
  await b.advance(20_000)
  assert.equal(ranAt, 0, 'toujours en pause après 20 s')
  await b.advance(20_000)
  await p
  assert.ok(ranAt - at >= 30_000)
})

test('un envoi qui ne revient jamais ne bloque pas la file', async () => {
  _resetOutbound()
  const stuck = paced(A, () => new Promise(() => {}))
  const next = paced(B2, async () => 'ok')
  stuck.catch(() => {})
  await b.advance(120_000)
  assert.equal(await next, 'ok')
  await assert.rejects(stuck, /délai dépassé/)
})

test('infos de groupe : une seule demande à WhatsApp, puis cache jusqu’à un changement de membres', async () => {
  _resetGroupCache()
  let calls = 0
  b.sock.groupMetadata = async () => {
    calls++
    return { id: A, participants: [] }
  }
  await cachedGroupMetadata(A)
  await cachedGroupMetadata(A)
  await Promise.all([cachedGroupMetadata(B2), cachedGroupMetadata(B2)])
  assert.equal(calls, 2)
  await b.sock.ev.emit('group-participants.update', { id: A, participants: [], action: 'add' })
  await cachedGroupMetadata(A)
  assert.equal(calls, 3)
  forgetGroup(A)
  await b.advance(31 * 60_000)
  await cachedGroupMetadata(B2)
  assert.equal(calls, 4, 'expiré après 30 min')
})

test('messages envoyés mémorisés pour les demandes de renvoi', async () => {
  rememberSent({ key: { id: 'X1' }, message: { conversation: 'salut' } })
  assert.deepEqual(await getMessage({ id: 'X1' }), { conversation: 'salut' })
  assert.equal(await getMessage({ id: 'inconnu' }), undefined)
})

test('405 : attente de 2 min, sans martèlement', () => {
  const p = reconnectPlan(405, 0, 0.5)
  assert.equal(p.delayMs, 120_000)
  assert.match(p.note, /405/)
})

test('plafond de groupes : le 3e groupe est refusé une seule fois, les deux premiers jouent', async () => {
  _resetAdmission()
  b.mark()
  await b.send(A, '237676000001', '/imposteur aide')
  await b.send(B2, '237676000001', '/imposteur aide')
  await b.advance(5000)
  assert.ok(b.sock.sent.some((r) => r.jid === A), 'groupe 1 servi')
  assert.ok(b.sock.sent.some((r) => r.jid === B2), 'groupe 2 servi')
  b.mark()
  await b.send(C, '237676000001', '/imposteur aide')
  await b.advance(5000)
  const toC = b.sock.sent.slice().filter((r) => r.jid === C)
  assert.equal(toC.length, 1)
  assert.match(toC[0].content.text, /2 groupes/)
  await b.send(C, '237676000002', '/imposteur aide')
  await b.advance(5000)
  assert.equal(b.sock.sent.filter((r) => r.jid === C).length, 1, 'une seule explication')
})

test('plafond : un groupe quitté libère sa place', async () => {
  _resetAdmission()
  syncPresent([A, B2, C]) // A et B2 admis (déjà en base), C refusé
  assert.deepEqual(syncPresent([A, C]), [], 'B2 parti : la place revient à C')
  b.mark()
  await b.send(C, '237676000003', '/imposteur aide')
  await b.advance(5000)
  assert.ok(b.sock.sent.filter((r) => r.jid === C).some((r) => !/2 groupes/.test(r.content.text || '')))
})
