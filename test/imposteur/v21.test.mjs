import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const { packRecord, specialty, specText, MIN_PACK_GAMES } = await import('../../src/games/imposteur/storage/packstats.js')
const { groupIdentity } = await import('../../src/games/imposteur/storage/groupinfo.js')
const { groupeSvg } = await import('../../src/games/imposteur/render/groupe.js')
const { profileSvg } = await import('../../src/games/imposteur/render/profile.js')
const { levelOf, canPrestige, totalXp } = await import('../../src/games/imposteur/game/levels.js')

const GRP = '120363000000000099@g.us'
const A = '237600000011'
const B = '237600000012'
const row = (num, role, won, points, pack) => ({ num, jid: jid(num), name: `Joueur ${num.slice(-2)}`, role, won, points, pack })
const at = (d, h) => new Date(2023, 10, d, h, 5).getTime()

test('spécialité : seuil de parties, meilleur et pire pack, anciennes parties ignorées', () => {
  let n = 0
  const play = (pack, won) => scores.recordGame(GRP, `s${++n}`, [row(A, 'civil', won, won ? 3 : 0, pack), row(B, 'civil', !won, !won ? 3 : 0, pack)], at(6 + (n % 5), 20))
  for (let i = 0; i < 5; i++) play('foot', true)
  play('foot', false)
  for (let i = 0; i < 4; i++) play('cuisine', false)
  play('cuisine', true)
  play('musique', true) // 1 seule partie : trop peu
  scores.recordGame(GRP, 'old', [row(A, 'civil', true, 3, undefined)], at(5, 10)) // ancienne partie : pack inconnu
  const rec = packRecord(GRP, A)
  assert.equal(rec.find((r) => r.pack === 'foot').games, 6)
  assert.ok(!rec.some((r) => r.pack === null))
  const sp = specialty(rec)
  assert.equal(sp.best.pack, 'foot')
  assert.equal(sp.worst.pack, 'cuisine')
  assert.ok(!sp.best.pack.includes('musique') && MIN_PACK_GAMES === 3)
  assert.match(specText(sp.best, 'Spécialiste'), /Spécialiste .* 83 %/)
  assert.deepEqual(specialty([{ pack: 'x', games: 2, wins: 2 }]), { best: null, worst: null })
})

test('/imposteur stats : spécialité dans le texte de repli', async () => {
  globalThis.__renderFail = true
  b.mark()
  await b.send(GRP, A, '/imposteur stats global')
  const m = globalThis.__sock.sent.filter((x) => x.jid === GRP && x.content.text).at(-1).content.text
  assert.match(m, /Spécialiste/)
  assert.match(m, /Point faible/)
  globalThis.__renderFail = false
  ;(await import('../../src/games/imposteur/render/health.js'))._reset()
  const s = scores.playerStats(GRP, A)
  assert.match(profileSvg(s, 'A', { spec: { best: { name: 'Foot', rate: 0.83, wins: 5, games: 6 }, worst: null } }), /SPÉCIALITÉ/)
})

test('prestige : refusé avant le niveau 20, confirmation, retour au niveau 1, étoile', async () => {
  const G = 'prest@g.us'
  scores.recordGame(G, 'p0', [row(A, 'civil', true, 3, 'foot')], at(7, 20))
  b.mark()
  await b.send(G, A, '/imposteur prestige')
  assert.ok(b.has(/réservé aux joueurs de niveau 20/))
  // XP énorme : 80 parties à 40 points
  for (let i = 0; i < 80; i++) scores.recordGame(G, `p${i + 1}`, [row(A, 'civil', true, 40, 'foot')], at(8, 20))
  assert.ok(canPrestige(scores.playerStats(G, A)))
  await b.advance(11000)
  b.mark()
  await b.send(G, A, '/imposteur prestige')
  assert.ok(b.has(/Prestige 1.*prestige oui/s))
  assert.equal(scores.playerStats(G, A).prestige, 0, 'pas de changement sans confirmation')
  await b.advance(11000)
  b.mark()
  await b.send(G, A, '/imposteur prestige oui')
  assert.ok(b.has(/passe \*Prestige 1\*/))
  const s = scores.playerStats(G, A)
  assert.equal(s.prestige, 1)
  assert.equal(levelOf(s).level, 1)
  assert.equal(s.wins, 81, 'les victoires restent')
  assert.ok(totalXp(s) > 0)
  assert.equal(scores.overallRanking(G, 3)[0].prestige, 1)
  await b.advance(11000)
  b.mark()
  await b.send(G, A, '/imposteur prestige oui')
  assert.ok(b.has(/réservé aux joueurs de niveau 20/), 'plus de double prestige')
  assert.match(profileSvg(s, 'A'), /★/)
  scores.resetScores(G)
  assert.equal(scores.playerStats(G, A), null)
})

test('/imposteur groupe : carte d’identité, texte de repli, aucune mention', async () => {
  const info = groupIdentity(GRP)
  assert.ok(info.games >= 10)
  assert.equal(info.pack.id, 'foot')
  assert.ok(info.impRate >= 0 && info.impRate <= 100)
  assert.ok(info.day && info.hour)
  assert.match(groupeSvg(info), /CARTE D’IDENTITÉ/)
  b.mark()
  await b.send(GRP, A, '/imposteur groupe')
  const m = globalThis.__sock.sent.filter((x) => x.jid === GRP && x.content.image).at(-1)
  assert.match(m.content.caption, /Carte d’identité/)
  assert.deepEqual(m.content.mentions || [], [])
  b.mark()
  await b.send('vide@g.us', A, '/imposteur groupe')
  assert.ok(b.has(/Pas encore de partie/))
})
