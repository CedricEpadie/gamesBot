import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { announceUpdates, newsFor, updateText } = await import('../../src/games/imposteur/game/updates.js')
const { compareVersions, CHANGELOG } = await import('../../src/games/imposteur/content/changelog.js')
const { getSetting } = await import('../../src/games/imposteur/storage/settings.js')
const { createGame } = await import('../../src/games/imposteur/game/store.js')

const G1 = '120363000000000091@g.us'
const G2 = '120363000000000092@g.us'
const row = (n) => ({ num: n, jid: jid(n), name: 'X', role: 'civil', won: true, points: 3 })
for (const g of [G1, G2]) scores.recordGame(g, `u-${g}`, [row('237677770001')], Date.now())

test('versions : comparaison et sélection des nouveautés', () => {
  assert.ok(compareVersions('1.14.0', '1.13.0') > 0)
  assert.ok(compareVersions('1.9.0', '1.10.0') < 0)
  assert.equal(newsFor('1.13.0', '1.14.0').length, 1)
  assert.equal(newsFor(null, '1.14.0').length, 3, 'au plus 3 entrées pour un groupe qui n’a rien vu')
  assert.equal(newsFor('1.14.0', '1.14.0').length, 0)
  assert.ok(CHANGELOG.every((e) => e.items.length && e.items.join('').length < 500))
})

test('annonce unique par groupe ; partie en cours = on attend ; pas de nouvelle annonce ensuite', async () => {
  b.mark()
  const g = createGame({ key: G2, mode: 'classique', starter: { num: '237677770001', jid: jid('237677770001'), dm: jid('237677770001'), ids: new Set(['237677770001']), name: 'X' } })
  assert.ok(g)
  const n = await announceUpdates({ current: '1.14.0', pause: false })
  assert.equal(n, 1)
  assert.equal(getSetting(G1, 'changelog_seen'), '1.14.0')
  assert.equal(getSetting(G2, 'changelog_seen'), null, 'groupe en partie : reporté')
  assert.equal(b.count(/Nouveautés du bot/), 1)
  assert.match(b.last(/Nouveautés du bot/), /\/pari/)
  const { removeGame } = await import('../../src/games/imposteur/game/store.js')
  removeGame(G2)
  assert.equal(await announceUpdates({ current: '1.14.0', pause: false }), 1)
  assert.equal(await announceUpdates({ current: '1.14.0', pause: false }), 0, 'une seule fois')
  assert.match(updateText(newsFor(null, '1.14.0')), /Version 1\.13/)
})
