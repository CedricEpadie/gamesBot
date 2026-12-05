import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, jid } from './helpers.mjs'

const b = await boot()
const scores = await import('../../src/games/imposteur/storage/scores.js')
const rel = await import('../../src/games/imposteur/storage/relations.js')
const { detailOf, DETAILS } = await import('../../src/games/imposteur/commands/help.js')
const { profileSvg } = await import('../../src/games/imposteur/render/profile.js')

const GRP = '120363000000000033@g.us'
const A = '237600000031'
const B = '237600000032'
const C = '237600000033'
const row = (num, role, won) => ({ num, jid: jid(num), name: `Joueur ${num.slice(-2)}`, role, won, points: won ? 3 : 0 })
let n = 0
const at = (d) => new Date(2023, 10, d, 20).getTime()
// A est imposteur dans 3 parties : B le vote à chaque fois (3 à raison), C 2 fois ; A est civil dans 2 parties : B le vote à tort 2 fois
const game = (rows, votes, d) => {
  const id = `r${++n}`
  scores.recordGame(GRP, id, rows, at(d))
  rel.recordAccusations(GRP, id, votes, at(d))
}
for (let i = 0; i < 3; i++) game([row(A, 'imposteur', false), row(B, 'civil', true), row(C, 'civil', true)], [[B, A], i < 2 ? [C, A] : [C, B], [A, B]], 1 + i)
for (let i = 0; i < 2; i++) game([row(A, 'civil', true), row(B, 'imposteur', false), row(C, 'civil', true)], [[B, A], [C, B], [A, B]], 5 + i)

test('relations : bête noire, chasseur, victime', () => {
  const t = rel.playerTies(GRP, A)
  assert.equal(t.nemesis.num, B)
  assert.equal(t.nemesis.n, 5)
  assert.equal(t.nemesis.wrong, 2)
  assert.equal(t.hunter.num, B)
  assert.equal(t.hunter.n, 3)
  assert.equal(t.victim.num, B) // A vote B 2 fois quand B est imposteur (2 parties) ; en 3 premières B est civil
  assert.equal(t.victim.n, 2)
  const tc = rel.playerTies(GRP, C)
  assert.equal(tc.nemesis, null, 'moins de 3 votes contre C')
})

test('/imposteur stats : relations dans le texte et sur la carte', async () => {
  globalThis.__renderFail = true
  await b.send(GRP, A, '/imposteur stats global')
  const m = globalThis.__sock.sent.filter((x) => x.jid === GRP && x.content.text).at(-1).content.text
  assert.match(m, /Bête noire : Joueur 32 t’a accusé 5 fois \(dont 2 à tort\)/)
  assert.match(m, /Chasseur : Joueur 32 t’a démasqué 3 fois/)
  assert.match(m, /Victime : tu as démasqué Joueur 32 2 fois/)
  globalThis.__renderFail = false
  ;(await import('../../src/games/imposteur/render/health.js'))._reset()
  const s = scores.playerStats(GRP, A)
  assert.match(profileSvg(s, 'A', { ties: { nemesis: { name: 'Boris', n: 5, wrong: 2 }, hunter: null, victim: null } }), /RELATIONS/)
})

test('/imposteur aide : liste seule, détail par commande, alias, commande inconnue', async () => {
  b.mark()
  await b.send(GRP, A, '/imposteur aide')
  assert.ok(b.has(/les commandes/))
  await b.advance(21000)
  b.mark()
  await b.send(GRP, A, '/imposteur aide top')
  assert.ok(b.has(/top imposteur.*top civils/s))
  await b.advance(21000)
  b.mark()
  await b.send(GRP, A, '/imposteur aide /vs')
  assert.ok(b.has(/versus @joueur/))
  b.mark()
  await b.send(GRP, A, '/imposteur aide zzz')
  assert.ok(b.has(/Je ne connais pas la commande/))
  for (const k of Object.keys(DETAILS)) assert.ok(detailOf(k), k)
  assert.ok(detailOf('join'))
})

test('durées par défaut : débat 90 s, vote 60 s, réglables', async () => {
  const { spawnSync } = await import('node:child_process')
  const run = (env) => spawnSync(process.execPath, ['--input-type=module', '-e', "const { config } = await import('./src/games/imposteur/config.js'); console.log(config.game.discussSeconds, config.game.voteSeconds)"], { env: { ...process.env, DISCUSS_SECONDS: '', VOTE_SECONDS: '', NO_COLOR: '1', FORCE_COLOR: '0', ...env }, cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' }).stdout.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '').trim()
  assert.equal(run({}), '90 60')
  assert.equal(run({ DISCUSS_SECONDS: '120', VOTE_SECONDS: '5' }), '120 15')
})
