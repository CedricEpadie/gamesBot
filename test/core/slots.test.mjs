import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acquireSlot, releaseSlot, slotCount, _resetSlots } from '../../src/core/slots.js'

test('emplacements : au plus N propriétaires, libérés à la fin, reprise forcée', () => {
  _resetSlots()
  assert.ok(acquireSlot('secret', 'g1', 1))
  assert.ok(acquireSlot('secret', 'g1', 1), 'déjà propriétaire : idempotent')
  assert.ok(!acquireSlot('secret', 'g2', 1), 'complet')
  assert.equal(slotCount('secret'), 1)
  releaseSlot('secret', 'g1')
  assert.ok(acquireSlot('secret', 'g2', 1))
  assert.ok(acquireSlot('secret', 'g3', 0, { force: true }), 'une partie reprise garde son emplacement')
  assert.equal(slotCount('secret'), 2)
})

test('emplacements : max = 0 désactive la fonction (aucun emplacement)', () => {
  _resetSlots()
  assert.ok(!acquireSlot('secret', 'g1', 0))
})
