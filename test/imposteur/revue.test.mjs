import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { getDb } = await import('../../src/games/imposteur/storage/db.js')
const { setSetting, getSetting } = await import('../../src/games/imposteur/storage/settings.js')

const G = '120363000000000808@g.us'
const row = (num, won, points) => ({ num, jid: jid(num), name: 'X', role: 'civil', won, points })

test('une partie enregistrée deux fois ne compte qu’une fois (index unique)', () => {
  scores.recordGame(G, 'dup#1', [row('237677000001', true, 5), row('237677000002', false, 0)], Date.now())
  scores.recordGame(G, 'dup#1', [row('237677000001', true, 5), row('237677000002', false, 0)], Date.now())
  assert.equal(scores.playerStats(G, '237677000001').games, 1)
  assert.equal(scores.playerStats(G, '237677000001').points, 5)
  assert.equal(getDb().prepare('PRAGMA user_version').get().user_version >= 9, true)
})

test('reset : efface scores, paris, rivalités et tous les réglages liés (prestige, style, saison…)', () => {
  for (const k of ['prestige:1', 'style:1', 'saison_champ:1', 'season_champ:2023-11-06', 'defi:1:a:1', 'saison_closed', 'rematch']) setSetting(G, k, '{"n":1}')
  setSetting(G, 'changelog_seen', '2.5.1') // pas un réglage de score : conservé
  const other = '120363000000000809@g.us'
  scores.recordGame(other, 'o#1', [row('237677000003', true, 3)], Date.now())
  setSetting(other, 'prestige:3', '{"n":1}')
  assert.ok(scores.resetScores(G) >= 2)
  for (const k of ['prestige:1', 'style:1', 'saison_champ:1', 'season_champ:2023-11-06', 'defi:1:a:1', 'saison_closed', 'rematch']) assert.equal(getSetting(G, k), null, k)
  assert.equal(getSetting(G, 'changelog_seen'), '2.5.1')
  assert.equal(scores.playerStats(other, '237677000003').games, 1, 'les autres groupes ne sont pas touchés')
  assert.equal(getSetting(other, 'prestige:3'), '{"n":1}')
  assert.ok(scores.resetScores() >= 1)
  assert.equal(getSetting(other, 'prestige:3'), null)
})
