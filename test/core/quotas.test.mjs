// Quotas stricts sur les opérations de groupe (créer, ajouter, retirer, lien, quitter) et façade du socket.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot } from '../imposteur/helpers.mjs'

const b = await boot({ env: { GROUP_CREATE_PER_DAY: '2', GROUP_OPS_PER_HOUR: '6', GROUP_OP_GAP_MIN_MS: '3000', GROUP_OP_GAP_MAX_MS: '3000' } })
const { sock } = await import('../../src/core/whatsapp/socket.js')
const { governGroupOp, GroupQuotaError, essentialGroupOps, groupOpsUsage, _resetOutbound } = await import('../../src/core/whatsapp/outbound.js')

const calls = []
b.sock.groupCreate = async (name, parts) => (calls.push(['create', Date.now()]), { id: `nouveau-${calls.length}@g.us` })
b.sock.groupParticipantsUpdate = async (jid, parts, act) => (calls.push([act, Date.now()]), [])
b.sock.groupInviteCode = async () => (calls.push(['code', Date.now()]), 'CODE')
b.sock.groupLeave = async () => calls.push(['leave', Date.now()])
b.sock.groupSettingUpdate = async () => calls.push(['setting', Date.now()])

test('les opérations de groupe sont espacées de 3 s : jamais de rafale d’ajouts', async () => {
  _resetOutbound()
  calls.length = 0
  const ops = Promise.all([1, 2, 3].map((i) => sock.groupParticipantsUpdate(`g${i}@g.us`, ['x@s.whatsapp.net'], 'add')))
  await b.advance(30_000)
  await ops
  assert.equal(calls.length, 3)
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i][1] - calls[i - 1][1] >= 3000, `écart ${calls[i][1] - calls[i - 1][1]} ms`)
})

test('création de groupes : au plus 2 par 24 h, la troisième est refusée AVANT d’atteindre WhatsApp', async () => {
  _resetOutbound()
  calls.length = 0
  for (let i = 0; i < 2; i++) {
    const p = sock.groupCreate('Meute', ['a@s.whatsapp.net'])
    await b.advance(10_000)
    assert.ok((await p).id)
  }
  const refused = sock.groupCreate('Meute', ['a@s.whatsapp.net'])
  const done = assert.rejects(refused, (e) => e instanceof GroupQuotaError)
  await b.advance(10_000)
  await done
  assert.equal(calls.filter((c) => c[0] === 'create').length, 2, 'WhatsApp n’a vu que 2 créations')
  // 24 h plus tard : de nouveau possible
  await b.advance(24 * 3_600_000 + 1000)
  const again = sock.groupCreate('Meute', ['a@s.whatsapp.net'])
  await b.advance(10_000)
  assert.ok((await again).id)
})

test('opérations par heure : plafond à 6, puis refus ; reprise une heure plus tard', async () => {
  _resetOutbound()
  calls.length = 0
  for (let i = 0; i < 6; i++) {
    const p = sock.groupInviteCode('g@g.us')
    await b.advance(5000)
    await p
  }
  assert.equal(groupOpsUsage().opsLastHour, 6)
  const refused = assert.rejects(sock.groupParticipantsUpdate('g@g.us', ['x@s.whatsapp.net'], 'remove'), GroupQuotaError)
  await b.advance(5000)
  await refused
  assert.equal(calls.length, 6)
  await b.advance(3_600_000 + 1000)
  const p = sock.groupParticipantsUpdate('g@g.us', ['x@s.whatsapp.net'], 'remove')
  await b.advance(5000)
  await p
  assert.equal(calls.length, 7)
})

test('un nettoyage (dissoudre un groupe) n’est jamais bloqué par les quotas, mais reste espacé', async () => {
  _resetOutbound()
  calls.length = 0
  for (let i = 0; i < 6; i++) {
    const p = sock.groupInviteCode('g@g.us')
    await b.advance(5000)
    await p
  }
  const cleanup = essentialGroupOps(async () => {
    await sock.groupParticipantsUpdate('g@g.us', ['x@s.whatsapp.net'], 'remove')
    await sock.groupLeave('g@g.us')
  })
  await b.advance(20_000)
  await cleanup
  assert.deepEqual(calls.slice(-2).map((c) => c[0]), ['remove', 'leave'])
  assert.ok(calls.at(-1)[1] - calls.at(-2)[1] >= 3000)
})

test('verrouiller / déverrouiller un groupe n’entre pas dans les quotas (seulement espacé)', async () => {
  _resetOutbound()
  calls.length = 0
  for (let i = 0; i < 10; i++) {
    const p = sock.groupSettingUpdate('g@g.us', 'announcement')
    await b.advance(3000)
    await p
  }
  assert.equal(calls.length, 10)
  assert.equal(groupOpsUsage().opsLastHour, 0)
})

test('governGroupOp : sans limite (0), tout passe', async () => {
  _resetOutbound()
  const { core } = await import('../../src/config.js')
  const keep = { ...core.groupOps }
  Object.assign(core.groupOps, { createPerDay: 0, opsPerHour: 0, gapMinMs: 0, gapMaxMs: 0 })
  for (let i = 0; i < 100; i++) await governGroupOp('create')
  Object.assign(core.groupOps, keep)
})

test('la façade : un envoi passe par la file (rate-limit → pause) et se souvient du message envoyé', async () => {
  _resetOutbound()
  b.mark()
  const sent = sock.sendMessage('237600000001@s.whatsapp.net', { text: 'bonjour' })
  await b.advance(5000)
  const r = await sent
  assert.ok(r.key.id)
  assert.ok(b.has(/bonjour/))
})
