import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, startGame, playClues, currentTurn, G, PL, jid } from './helpers.mjs'

const b = await boot()
const { getGame } = await import('../../src/games/imposteur/game/store.js')
const { recordBets, seerStreaks, lynxTier, seerRanking } = await import('../../src/games/imposteur/storage/bets.js')
const { serializeGame, deserializeGame } = await import('../../src/games/imposteur/game/persistence.js')
const { styleClash } = await import('../../src/games/imposteur/game/stylematch.js')
const S = (n) => PL[n]

// Chacun des `voters` vote selon la table { votant: suspect } ; le lanceur ouvre le vote
const vote = async (table) => {
  await b.send(G, PL[0], '/imposteur vote')
  for (const [v, t] of Object.entries(table)) await b.send(G, v, `c'est @${t}`, [jid(t)])
}
const dmsTo = (n) => b.sock.sent.filter((r) => r.jid === jid(n) && r.content.text).map((r) => r.content.text)

test('rappel en privé : à 20 s, le joueur dont c’est le tour reçoit un message discret', async () => {
  const { P } = await startGame(b, { n: 4 })
  const who = currentTurn(b)
  assert.ok(who)
  assert.ok(!dmsTo(who).some((t) => /Plus que 20 s/.test(t)), 'pas de rappel trop tôt')
  await b.advance(21000) // 40 s − 20 s
  assert.ok(dmsTo(who).some((t) => /C’est ton tour dans la partie.*Plus que 20 s/s.test(t)), 'rappel reçu')
  const other = P.find((p) => p !== who)
  assert.ok(!dmsTo(other).some((t) => /Plus que 20 s/.test(t)), 'les autres ne reçoivent rien')
  await b.send(G, PL[0], '/imposteur stop')
})

test('moment fort : civil accusé à l’unanimité', async () => {
  const { P, imposters, civils } = await startGame(b, { n: 4 })
  await playClues(b)
  const target = civils[0]
  await vote(Object.fromEntries(P.filter((p) => p !== target).map((p) => [p, target])))
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 90000))
  assert.match(b.last(/Moment fort/) || '', /unanimité|tout le monde a voté contre/)
})

test('moment fort : imposteur sans aucun vote', async () => {
  const { P, imposters, civils } = await startGame(b, { n: 5 })
  await playClues(b)
  const [A, B, C, D] = civils
  await vote({ [B]: A, [C]: A, [D]: A, [A]: B, [imposters[0]]: B })
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 90000))
  assert.match(b.last(/Moment fort/) || '', /aucun vote|zéro vote/)
})

test('moment fort : une seule voix d’écart ; victoire volée sur le mot', async () => {
  let { P, imposters, civils } = await startGame(b, { n: 5 })
  await playClues(b)
  const I = imposters[0]
  const [A, B, C, D] = civils
  await vote({ [A]: I, [B]: I, [C]: I, [D]: A, [I]: A })
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, I, 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 30000))
  assert.match(b.last(/Moment fort/) || '', /une seule voix|un vote de plus/)

  ;({ P, imposters, civils } = await startGame(b, { n: 5 }))
  await playClues(b)
  const word = getGame(G).word
  await vote({ [civils[0]]: imposters[0], [civils[1]]: imposters[0], [civils[2]]: imposters[0], [civils[3]]: imposters[0] })
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imposters[0], word)
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 30000))
  assert.match(b.last(/Moment fort/) || '', /volé la victoire|renverse la partie/)
})

test('pas de moment fort quand rien de spécial (égalité de votes nette)', async () => {
  const { P, imposters, civils } = await startGame(b, { n: 4 })
  await playClues(b)
  // 4 joueurs : I→A, A→B, B→A, C→I : A 2 voix, I 1 voix, B 1 voix : écart 1 mais seulement 4 votes -> comptent ; on évite en faisant voter 3 seulement
  await vote({ [civils[0]]: imposters[0], [civils[1]]: imposters[0] })
  await b.advance(100000)
  if (b.has(/Dernière chance/)) await b.send(G, imposters[0], 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 60000))
  assert.ok(!/Moment fort/.test(b.last(/FIN DE PARTIE|Récap des indices/) || ''))
})

test('paris sur le camp : miser, changer, persister, résoudre', async () => {
  const { P, imposters, civils } = await startGame(b, { n: 4 })
  const say = async (from, text, m = []) => {
    const n = b.texts().length
    await b.send(G, from, text, m)
    return b.texts().slice(n).join('\n')
  }
  assert.match(await say(S(10), '/imposteur pari civils'), /mise sur la victoire de les \*civils\*|mise sur la victoire des|mise sur la victoire de/)
  assert.match(await say(S(10), '/imposteur pari imposteur'), /change son pari/)
  await say(S(11), '/imposteur pari civils')
  await say(S(12), '/imposteur pari @x', [jid(imposters[0])]) // pari sur un suspect : indépendant du camp
  assert.equal(getGame(G).campBets.size, 2)
  assert.equal(getGame(G).bets.size, 1)
  const back = deserializeGame(JSON.parse(JSON.stringify(serializeGame(getGame(G)))))
  assert.equal(back.campBets.get(S(10)).side, 'imposteur')
  assert.match(await say(P[0], '/imposteur pari civils'), /réservés aux spectateurs/)
  await playClues(b)
  await vote(Object.fromEntries(P.filter((p) => p !== imposters[0]).map((p) => [p, imposters[0]])))
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imposters[0], 'zzzzz') // les civils gagnent
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 30000))
  const txt = b.last(/Bon camp/) || ''
  assert.match(txt, new RegExp(`@${S(11)}`))
  assert.ok(!new RegExp(`Bon camp[^\\n]*@${S(10)}`).test(txt), 'S10 avait misé sur l’autre camp')
  const rows = seerRanking(G, {}, 20)
  assert.equal(rows.find((r) => r.num === S(11)).hits, 1)
  assert.equal(rows.find((r) => r.num === S(10)).hits, 0)
  assert.equal(rows.find((r) => r.num === S(12)).hits, 1)
})

test('Œil de lynx : séries, paliers 3 / 5 / 10, affichage et annonce', async () => {
  assert.equal(lynxTier(2), null)
  assert.equal(lynxTier(3).icon, '🥉')
  assert.equal(lynxTier(7).icon, '🥈')
  assert.equal(lynxTier(10).icon, '🥇')
  // S(13) : 2 bonnes, 1 ratée, 2 bonnes → série en cours 2, meilleure 2 ; S(14) : 3 de suite
  const mk = (n, hit) => ({ num: S(n), jid: jid(S(n)), target: 'civils', hit, kind: 'camp' })
  const G2 = '120363000000000093@g.us'
  for (const h of [true, true, false, true, true]) recordBets(G2, 'g', [mk(13, h)])
  for (let i = 0; i < 3; i++) recordBets(G2, 'g', [mk(14, true)])
  const st = seerStreaks(G2)
  assert.deepEqual(st.get(S(13)), { current: 2, best: 2 })
  assert.deepEqual(st.get(S(14)), { current: 3, best: 3 })
  const rows = seerRanking(G2)
  assert.equal(rows[0].num, S(13))
  await b.send(G2, S(5), '/imposteur voyants')
  const t = b.last(/Voyants de la semaine/) || ''
  assert.match(t, /Œil de lynx 🥉/)
  assert.match(t, /3 d’affilée/)
})

test('Œil de lynx : le titre est annoncé à la fin de la partie qui le débloque', async () => {
  const mk = (hit) => ({ num: S(11), jid: jid(S(11)), target: 'civils', hit, kind: 'camp' })
  // S(11) a déjà une bonne devinette (test des paris) : on lui en ajoute une, la partie en donnera la 3e
  recordBets(G, 'seed', [mk(true)])
  const { P, imposters } = await startGame(b, { n: 4 })
  await b.send(G, S(11), '/imposteur pari civils')
  await playClues(b)
  await vote(Object.fromEntries(P.filter((p) => p !== imposters[0]).map((p) => [p, imposters[0]])))
  assert.ok(await b.waitFor(/Dernière chance/, 90000))
  await b.send(G, imposters[0], 'zzzzz')
  assert.ok(await b.waitFor(/FIN DE PARTIE/, 30000))
  assert.match(b.last(/Œil de lynx/) || '', new RegExp(`@${S(11)} débloque le titre \\*Œil de lynx\\* : 3 bonnes devinettes`))
})

const base = { games: 0, wins: 0, points: 0, asImposter: 0, impWins: 0, civGames: 0, civWins: 0, streak: 0, bestStreak: 0, rightVotes: 0, wrongVotes: 0, votes: 0, abstain: 0, talk: 0, received: 8, clues: 0, missed: 0, stolen: 0, champSeasons: 0, form: [], rank: 1, players: 3 }
test('/imposteur versus : choc des styles avec les chiffres ; rien si un joueur est encore Novice', () => {
  const a = { ...base, games: 8, talk: 80 }
  const c = { ...base, games: 8, talk: 4 }
  const t = styleClash(a, c)
  assert.match(t, /Le Bavard/)
  assert.match(t, /Le Silencieux/)
  assert.match(t, /\d/)
  assert.match(styleClash(a, { ...a }), /Deux \*Le Bavard\*|Même style/)
  assert.equal(styleClash(a, { ...base, games: 3 }), null)
})
