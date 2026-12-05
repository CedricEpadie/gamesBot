import './setup.js'
process.env.INFO_DELIVERY = 'text'
process.env.TIMEZONE = 'Africa/Douala'
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSock, mkPlayer } from './helpers.js'

const { setSock } = await import('../../src/games/loup/whatsapp/socket.js')
const { announceDueWeeks, remindDueWeeks } = await import('../../src/games/loup/weekly.js')
const S = await import('../../src/games/loup/persistence/stats.js')
const SO = await import('../../src/games/loup/persistence/social.js')
const SE = await import('../../src/games/loup/persistence/seasons.js')
const { getDb } = await import('../../src/games/loup/persistence/db.js')
const { games } = await import('../../src/games/loup/state.js')
const P = await import('../../src/games/loup/periods.js')

const weeks = P.seasonWeeks(P.seasonWindow(0)) // saison 1 : 30 nov. → 27 déc. 2026
const at = (w, k) => weeks[w].start + (k + 1) * 3_600_000
const as = (i, role, alive = true) => ({ ...mkPlayer(i), role, alive })
const play = (chat, players, winner, when, { votes = [], bets = [] } = {}) => {
  const g = { key: chat, nightNo: 2, players, voteLog: votes.map(([n, x, y]) => ({ night: n, voter: x, target: y })), bets }
  S.recordGame(g, winner, { endedAt: when })
  SO.settleBets(g, { endedAt: when })
}
// lundi 7 déc. 09 h 30 locale (semaine 1 terminée) ; lundi 28 déc. 09 h 30 locale (fin de la saison 1)
const MON_W1 = Date.parse('2026-12-07T08:30:00Z')
const MON_END = Date.parse('2026-12-28T08:30:00Z')
const mine = (io, chat) => io.events.filter((e) => e.to === chat) // les fonctions traitent tous les groupes de la base : on regarde le nôtre
const fresh = () => {
  const io = makeSock()
  setSock(io.sock)
  return io
}

test('résumé du lundi : UNE seule carte avec MVP, voyant, rivalité et record battu ; seul le MVP est mentionné', async () => {
  const chat = 'sum1@g.us'
  const a = as(1, 'villageois'), b = as(2, 'villageois'), l = as(3, 'loup', false)
  const bet = (n, jid, name, target) => ({ num: String(n), jid, name, target })
  for (let k = 0; k < 2; k++) {
    play(chat, [a, b, l], 'village', at(0, k), { votes: [[1, a, b], [1, b, a]], bets: [bet(90, mkPlayer(90).jid, 'Madame Irma', l.num)] })
  }
  const io = fresh()
  await announceDueWeeks(MON_W1)
  assert.equal(mine(io, chat).length, 1, 'un seul message, pas plusieurs')
  const [e] = mine(io, chat)
  assert.match(e.text, /MVP de la semaine\* \(30 nov\. – 6 déc\.\)/)
  assert.match(e.text, /2 victoires \/ 2 parties/)
  assert.match(e.text, /🔮 Voyant de la semaine : Madame Irma — 2 bons paris sur 2/)
  assert.match(e.text, /⚔️ Rivalité de la semaine : Joueur[12] et Joueur[12] — 2 et 2 votes l’un contre l’autre/)
  assert.match(e.text, /🆕 Record battu : plus gros score — Joueur\d \(2 victoires, en une semaine\)/)
  assert.match(e.text, /repartent à zéro/)
  assert.doesNotMatch(e.text, /Champion de la saison/, 'pas de fin de saison cette semaine')
  assert.equal(e.mentions.length, 1, 'seul le MVP est notifié')
  const again = fresh()
  await announceDueWeeks(MON_W1)
  assert.equal(mine(again, chat).length, 0, 'une seule fois par semaine et par groupe')
})

test('résumé : seulement les blocs qui ont quelque chose à dire', async () => {
  const chat = 'sum2@g.us'
  const a = as(1, 'villageois'), l = as(3, 'loup', false)
  play(chat, [a, l], 'village', at(0, 1))
  play(chat, [a, l], 'village', at(0, 2))
  const io = fresh()
  await announceDueWeeks(MON_W1)
  const t = mine(io, chat)[0].text
  assert.match(t, /MVP de la semaine/)
  assert.doesNotMatch(t, /Voyant|Rivalité/, 'pas de paris ni de votes croisés : pas de bloc')
  // semaine sans MVP (une seule partie) et sans autre bloc : rien n'est envoyé
  const chat2 = 'sum2b@g.us'
  play(chat2, [as(1, 'villageois'), as(3, 'loup', false)], 'village', at(0, 1))
  const io2 = fresh()
  await announceDueWeeks(MON_W1)
  assert.equal(mine(io2, chat2).length, 0)
})

test('fin de saison : champion annoncé (mentionné) dans le même résumé, saison close, héritage créé', async () => {
  const chat = 'sum3@g.us'
  const a = as(1, 'villageois'), b = as(2, 'villageois'), l = as(3, 'loup', false)
  // 5 parties de a sur les semaines 0, 1 et 2 — aucune dans la dernière semaine ; b en joue 4
  for (const [w, k] of [[0, 1], [0, 2], [1, 1], [1, 2], [2, 1]]) play(chat, [a, b, l], 'village', at(w, k))
  const io = fresh()
  await announceDueWeeks(MON_END)
  assert.equal(mine(io, chat).length, 1, 'le groupe est servi même sans partie dans la dernière semaine')
  const ev = mine(io, chat)[0]
  const t = ev.text
  assert.match(t, /Champion de la saison 1\* : @\d+ — \d+ points/)
  assert.match(t, /Nouvelle saison 2/)
  assert.ok(ev.mentions.includes(mkPlayer(1).jid) || ev.mentions.includes(mkPlayer(2).jid), 'le champion est mentionné')
  assert.equal(SE.lastChampion(chat).season, 1)
  assert.ok(getDb().prepare('SELECT COUNT(*) c FROM season_carry WHERE chat = ? AND season = 2').get(chat).c >= 1, 'héritage de la saison suivante')
  const again = fresh()
  await announceDueWeeks(MON_END)
  assert.equal(mine(again, chat).length, 0)
  assert.equal(SE.closeSeason(chat, P.seasonWindow(0)), null, 'déjà close')
})

test('fin de saison sans champion (pas assez de parties) : dit simplement que la saison est terminée', async () => {
  const chat = 'sum4@g.us'
  play(chat, [as(1, 'villageois'), as(3, 'loup', false)], 'village', at(3, 1))
  const io = fresh()
  await announceDueWeeks(MON_END)
  assert.match(mine(io, chat)[0].text, /Saison 1 terminée : pas de champion/)
  assert.equal(SE.lastChampion(chat), null)
})

test('partie en cours : le résumé et la clôture attendent, sans rien perdre', async () => {
  const chat = 'sum5@g.us'
  play(chat, [as(1, 'villageois'), as(3, 'loup', false)], 'village', at(0, 1))
  play(chat, [as(1, 'villageois'), as(3, 'loup', false)], 'village', at(0, 2))
  games.set(chat, { key: chat })
  const io = fresh()
  await announceDueWeeks(MON_W1)
  assert.equal(mine(io, chat).length, 0, 'partie en cours : rien')
  games.delete(chat)
  const later = fresh()
  await announceDueWeeks(MON_W1)
  assert.equal(mine(later, chat).length, 1, 'envoyé dès la fin de la partie')
})

// ───────── Rappel du dimanche ─────────
// dimanche 6 déc. 2026 : 19 h 30 locale = 18 h 30 UTC ; 17 h 30 locale = 16 h 30 UTC
const SUN_EVENING = Date.parse('2026-12-06T18:30:00Z')
const SUN_AFTERNOON = Date.parse('2026-12-06T16:30:00Z')
const SATURDAY = Date.parse('2026-12-05T18:30:00Z')

test('rappel du dimanche à 18 h : MVP provisoire, défis presque réussis, point sur la saison', async () => {
  const chat = 'rem1@g.us'
  const a = as(1, 'villageois'), b = as(2, 'villageois'), l = as(3, 'loup', false)
  play(chat, [a, b, l], 'village', at(0, 1))
  play(chat, [a, b, l], 'village', at(0, 2))
  getDb().prepare('UPDATE players SET wins_wolf = 4 WHERE chat = ? AND jid = ?').run(chat, a.jid) // « Menteur né » : plus qu'une victoire en loup
  const io = fresh()
  assert.equal(await remindDueWeeks(SUN_AFTERNOON), 0, 'pas avant 18 h')
  assert.equal(await remindDueWeeks(SATURDAY), 0, 'pas un samedi')
  assert.equal(io.events.length, 0)
  await remindDueWeeks(SUN_EVENING)
  assert.equal(mine(io, chat).length, 1)
  const t = mine(io, chat)[0].text
  assert.match(t, /Dimanche, 18 h : dernière ligne droite/)
  assert.match(t, /MVP provisoire : @\d+ — 2 victoires \/ 2 parties/)
  assert.match(t, /Défis presque réussis/)
  assert.match(t, /plus que 1 pour « Menteur né » \(4\/5 victoires en loup\)/)
  assert.match(t, /Saison 1 — semaine 1\/4 : Joueur[12] mène avec \d+ points?/)
  assert.ok(mine(io, chat)[0].mentions.includes(a.jid))
  const again = fresh()
  await remindDueWeeks(SUN_EVENING)
  assert.equal(mine(again, chat).length, 0, 'un seul rappel par semaine et par groupe')
})

test('rappel : attend la fin d’une partie ; rien à dire = rien d’envoyé', async () => {
  const chat = 'rem2@g.us'
  const a = as(1, 'villageois'), b = as(2, 'villageois'), l = as(3, 'loup', false)
  play(chat, [a, b, l], 'village', at(0, 1))
  play(chat, [a, b, l], 'village', at(0, 2))
  games.set(chat, { key: chat })
  const io = fresh()
  await remindDueWeeks(SUN_EVENING)
  assert.equal(mine(io, chat).length, 0, 'partie en cours : rien')
  games.delete(chat)
  const later = fresh()
  await remindDueWeeks(SUN_EVENING)
  assert.equal(mine(later, chat).length, 1, 'envoyé dès la fin de la partie')

  // une seule partie, aucun titre proche : pas de MVP, pas de défi → pas de rappel
  const chat3 = 'rem3@g.us'
  play(chat3, [as(1, 'villageois'), as(3, 'loup', false)], 'village', at(0, 1))
  const io3 = fresh()
  await remindDueWeeks(SUN_EVENING)
  assert.equal(mine(io3, chat3).length, 0)
})
