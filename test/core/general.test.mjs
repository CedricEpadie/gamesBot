// Classement général : additionne les victoires de TOUS les jeux ; chaque jeu garde ses propres statistiques.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, G, PL, jid } from '../imposteur/helpers.mjs'

const b = await boot({ env: { GAMES: 'loup,imposteur', ROLE_DELIVERY: 'text', INFO_DELIVERY: 'text' } })
const { recordGame: recordLoup } = await import('../../src/games/loup/persistence/stats.js')
const imposteurScores = await import('../../src/games/imposteur/storage/scores.js')
const { generalStandings, generalText } = await import('../../src/core/general.js')
const { allGames } = await import('../../src/core/registry.js')

const say = async (chat, from, text) => {
  b.mark()
  await b.send(chat, from, text)
  await b.advance(3000)
  return b.texts().join('\n')
}
const wolfPlayer = (i, role, alive = true) => {
  const num = PL[i]
  return { num, jid: jid(num), dm: jid(num), ids: new Set([num]), name: `Joueur${i + 1}`, role, alive, death: null }
}

// Loup-Garou : A et C (villageois) gagnent, B (loup) perd
recordLoup({ key: G, nightNo: 2, players: [wolfPlayer(0, 'villageois'), wolfPlayer(1, 'loup', false), wolfPlayer(2, 'villageois')] }, 'village')
// Imposteur : A (civil) et B (imposteur) gagnent, C perd
const row = (i, role, won) => ({ num: PL[i], jid: jid(PL[i]), name: `Joueur${i + 1}`, role, won, points: won ? 3 : 0 })
imposteurScores.recordGame(G, 'partie-1', [row(0, 'civil', true), row(1, 'imposteur', true), row(2, 'civil', false)])

test('les victoires de chaque jeu s’additionnent par joueur', async () => {
  const rows = await generalStandings(G)
  assert.equal(rows.length, 3)
  const by = Object.fromEntries(rows.map((r) => [r.id, r]))
  assert.deepEqual([by[PL[0]].wins, by[PL[0]].games], [2, 2])
  assert.deepEqual([by[PL[1]].wins, by[PL[1]].games], [1, 2])
  assert.deepEqual([by[PL[2]].wins, by[PL[2]].games], [1, 2])
  assert.deepEqual(by[PL[0]].perGame, { loup: { games: 1, wins: 1 }, imposteur: { games: 1, wins: 1 } })
})

test('tri : victoires, puis taux de victoire, puis moins de parties', async () => {
  const rows = await generalStandings(G)
  assert.equal(rows[0].id, PL[0])
  assert.ok(rows[1].rate <= rows[0].rate)
})

test('/classement : texte avec le détail par jeu, sans mention', async () => {
  const t = await say(G, PL[0], '/classement')
  assert.match(t, /CLASSEMENT GÉNÉRAL\* — cette semaine/)
  assert.match(t, /🥇 Joueur1 — \*2\* victoires \/ 2 parties \(100 %\)/)
  assert.match(t, /🐺 1 • 🕵️ 1/)
  assert.doesNotMatch(t, /@\d{6,}/, 'personne n’est mentionné')
})

test('/classement global : depuis le début', async () => {
  const t = await say(G, PL[1], '/classement global')
  assert.match(t, /depuis le début/)
  assert.match(t, /Joueur1/)
})

test('un autre groupe n’y figure pas : classement vide', async () => {
  const t = await say('120363000000000077@g.us', PL[0], '/classement')
  assert.match(t, /Personne n’a encore joué/)
})

test('chaque jeu garde ses propres statistiques (ici : celles de l’Imposteur seul)', async () => {
  const [loup, imposteur] = [allGames().find((g) => g.id === 'loup'), allGames().find((g) => g.id === 'imposteur')]
  const li = await loup.standings(G, { global: true })
  const ii = await imposteur.standings(G, { global: true })
  assert.equal(li.reduce((n, r) => n + r.games, 0), 3)
  assert.equal(ii.reduce((n, r) => n + r.games, 0), 3)
  assert.equal(li.find((r) => r.id === PL[0]).wins, 1)
})

test('texte : singulier / pluriel et noms manquants', () => {
  const rows = [{ id: '237600000042', name: '', games: 1, wins: 1, rate: 1, perGame: { loup: { games: 1, wins: 1 } } }]
  const t = generalText(rows, { prefix: '/' })
  assert.match(t, /Joueur 0042 — \*1\* victoire \/ 1 partie /)
})
