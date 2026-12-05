// Phase 6 · Verdict : résultat du vote (élimination, manche suivante ou fin), dernière chance de
// l’imposteur démasqué, fin de partie avec points et classement.
//
// NB : verdict.js ↔ clues.js s’importent mutuellement (la manche suivante relance les indices) ;
// c’est sans danger car chaque fonction n’est appelée qu’à l’exécution, jamais à l’import.
import { config } from '../../config.js'
import { say, typing } from '../../whatsapp/messenger.js'
import { sayVisual } from '../../render/svg.js'
import { summarySvg } from '../../render/summary.js'
import { tag, stem, sleep } from '../../core/utils.js'
import { getGame, isActive } from '../store.js'
import { phaseTimer, stopTimers, endGame } from '../lifecycle.js'
import { alivePlayers, aliveImposters, hasId, isImposter, jidsOf } from '../players.js'
import { header } from '../phases-meta.js'
import { getMode } from '../modes/index.js'
import { gameRecap } from '../recap.js'
import { setupManche } from '../round.js'
import { finalizeScores, gameLines } from '../scoring.js'
import { recordGame, groupStats, withPeers, lastSeen } from '../../storage/scores.js'
import { recordPair } from '../balance.js'
import { momentFort } from '../highlights.js'
import { levelUps } from '../levels.js'
import { styleNews } from '../stylechange.js'
import { recordBets, seerStreaks, lynxTier } from '../../storage/bets.js'
import { groupRecords, brokenRecords } from '../../storage/records.js'
import { recordAccusations } from '../../storage/relations.js'
import { relationNews } from '../relations.js'
import { saveRematch } from '../rematch.js'
import { completeChallenges } from '../challenges.js'
import { titlesOf } from '../titles.js'
import { askTurn } from './clues.js'
import { count, ie, roleReveal, stillThere } from '../wording.js'
import { host } from '../voice.js'
import { persistGame } from '../persistence.js'
import { bump } from '../behavior.js'

const P = config.prefix
const { guessSeconds, clueRounds, minPlayers } = config.game
const { rounds } = config

// Un joueur qui n'a donné aucun de ses indices (temps écoulé à chaque tour) est éjecté de la partie :
//  • imposteur → la partie s'arrête, les civils gagnent (+points de victoire, pas de dernière chance) ;
//  • civil → il sort de la partie (ni vote ni accusation, pas de points de victoire) et le jeu continue, sauf s'il ne reste plus assez de joueurs.
// Retourne true si la partie est terminée.
export const ejectForSilence = async (key, g, p) => {
  g.ejected ??= new Set()
  g.ejected.add(p)
  g.voteStats = null // l'éjection n'est pas un vote
  bump(g, p, 'ejected')
  if (isImposter(g, p)) {
    await say(key, `🚪 ${tag(p.jid)} n’a donné aucun de ses ${clueRounds} indices : éjecté de la partie ! C’était ${roleReveal(true)}.\n${host('ejectedLiar')}`, [p.jid])
    await conclude(key, 'civils', `🚪 ${tag(p.jid)} éjecté pour silence : la partie s’arrête, tous les civils marquent ${count(config.scoring.civilsWin, 'point')}.`, [p.jid])
    return true
  }
  g.eliminated.add(p)
  persistGame(g)
  await say(key, `🚪 ${tag(p.jid)} n’a donné aucun de ses ${clueRounds} indices : éjecté de la partie ! C’était ${roleReveal(false)}.\n${host('ejectedCivil')}`, [p.jid])
  const left = alivePlayers(g).length
  const limit = g.format === 'rounds' ? rounds.stopAt : minPlayers - 1
  if (left <= limit) {
    await conclude(key, 'imposteur', `🔻 Il ne reste que *${left}* ${left > 1 ? 'joueurs' : 'joueur'} en jeu : trop peu pour continuer.`)
    return true
  }
  return false
}

// Résultat d’un vote : `accused` = joueur désigné (null = égalité ou aucun vote)
export const resolveVote = async (key, g, { accused, tie, ranking }) => {
  const multi = g.format === 'rounds'
  const extra = ranking.map(([p]) => p.jid)
  try {
    recordAccusations(key, g.gameId, [...(g.votes || [])].map(([voter, target]) => [voter.num, target.num])) // qui a voté contre qui (rivalités, /versus)
  } catch (e) {
    console.error('[imposteur] votes non enregistrés :', e.message)
  }

  if (!accused) {
    const why = tie
      ? `⚖️ Égalité des votes : personne n’est démasqué.\n${host('tie')}`
      : `🐔 Personne n’a osé voter : ${ie(g, 'l’imposteur passe', 'les imposteurs passent')} entre les mailles du filet.\n${host('noVote')}`
    return multi ? nextManche(key, g, why) : conclude(key, 'imposteur', why, extra)
  }

  const wasImposter = isImposter(g, accused)
  for (const [voter, target] of g.votes) if (target === accused && voter !== accused) bump(g, voter, 'herd') // a voté comme le groupe
  bump(g, accused, wasImposter ? 'caught' : 'fell')

  if (!multi) {
    if (!wasImposter) return conclude(key, 'imposteur', `❌ Le groupe a accusé ${tag(accused.jid)}… mais c’était un civil !\n${host('wrongAccuse', tag(accused.jid))}`, extra)
    g.guesser = accused
    return startGuess(key, g, accused)
  }

  // Plusieurs manches : le joueur désigné est éliminé, son rôle est révélé
  g.eliminated.add(accused)
  await say(key, `🚪 ${tag(accused.jid)} est éliminé… c’était ${roleReveal(wasImposter)} !\n${host(wasImposter ? 'eliminatedImposter' : 'eliminatedCivil')}`, [accused.jid])
  if (!isActive(g)) return

  const impsLeft = aliveImposters(g)
  if (wasImposter && impsLeft.length === 0) {
    g.guesser = accused // dernier imposteur démasqué : dernière chance de deviner le mot
    return startGuess(key, g, accused)
  }
  const left = alivePlayers(g).length
  if (left <= rounds.stopAt) {
    return conclude(key, 'imposteur', `🔻 Il ne reste que *${left}* joueurs et ${impsLeft.length > 1 ? 'les imposteurs sont toujours là' : 'l’imposteur est toujours là'} !`)
  }
  return nextManche(key, g, wasImposter ? `🥷 ${stillThere(impsLeft.length)}` : '❌ Un civil de moins…')
}

// Nouvelle manche : mêmes mots et mêmes rôles, joueurs encore en lice
const nextManche = async (key, g, why) => {
  g.manche++
  g.voteStats = null
  if (g.manche > rounds.maxManches) return conclude(key, 'imposteur', `⌛ Trop de manches sans verdict : ${ie(g, 'l’imposteur l’emporte', 'les imposteurs l’emportent')}.`)
  setupManche(g)
  g.phase = 'between' // aucun message de jeu accepté pendant l’annonce
  await say(key, `${why}\n\n➡️ *Manche ${g.manche}* : ${alivePlayers(g).length} joueurs encore en lice.`, jidsOf(g))
  await sleep(2500)
  if (!isActive(g)) return
  return askTurn(key)
}

// Compte à rebours de la dernière chance (aussi utilisé à la reprise après un redémarrage)
export const armGuess = (g, seconds) =>
  phaseTimer(g, seconds, () => conclude(g.key, 'civils', `⏱️ Le temps est écoulé : ${ie(g, 'l’imposteur n’a pas trouvé', 'le dernier imposteur n’a pas trouvé')} le mot.`), {
    marks: [20, 10, 5],
    tick: (m) => say(g.key, `⏳ ${tag(g.guesser.jid)} : plus que *${m} s* pour deviner le mot !`, [g.guesser.jid]),
  })

// L’imposteur a été démasqué (`top`) : il a une dernière chance de deviner le mot
export const startGuess = (key, g, top) => {
  g.phase = 'guess'
  g.guesser = top
  armGuess(g, guessSeconds)
  return say(
    key,
    `🎯 *${tag(top.jid)} est bien ${ie(g, 'l’imposteur', 'un imposteur')} !*\n${host('unmasked', tag(top.jid))}\n\n` +
      `${header('verdict', g)}Dernière chance : devine le *mot ${getMode(g.mode).guessWordLabel}* ` +
      `(catégorie : ${g.category}) en *un seul message*.\n⏱️ Tu as *${guessSeconds} s*. Si tu le trouves, ${ie(g, 'tu voles la victoire', 'les imposteurs volent la victoire')} !`,
    [top.jid]
  )
}

// Message du groupe pendant la dernière chance : seul l’imposteur démasqué est écouté, un seul essai
export const onGuessText = async (g, { chat, me, text }) => {
  if (!hasId(g.guesser, me.ids)) return
  // Singulier et pluriel sont équivalents (« mur » = « murs »), comme les accents et la casse
  const guess = stem(text)
  const secret = stem(g.word)
  const ok = guess.length >= 3 && (guess === secret || guess.includes(secret) || secret.split(' ').includes(guess))
  stopTimers(g)
  g.phase = 'verdict' // un seul essai
  await say(chat, `🎯 ${tag(g.guesser.jid)} tente : *${text.slice(0, 40)}*\n🥁 …\n${host('guessTry')}`, [g.guesser.jid])
  await typing(chat, 2500)
  if (!isActive(g)) return
  return conclude(
    chat,
    ok ? 'imposteur' : 'civils',
    ok
      ? `🎯 ${ie(g, 'L’imposteur a deviné le mot : il vole', 'Le dernier imposteur a deviné le mot : les imposteurs volent')} la victoire !\n${host('guessHit')}`
      : `❌ « ${text.slice(0, 40)} » n’était pas le bon mot.\n${host('guessMiss')}`,
    [],
    ok
  )
}

// Nouveaux titres et surnoms gagnés pendant la partie (comparaison avant / après l'enregistrement)
const progress = (g, before, after) => {
  const out = []
  for (const p of g.players) {
    const prev = withPeers(before, p.num)
    const now = withPeers(after, p.num)
    if (!now) continue
    const had = new Map(titlesOf(prev || {}).map((x) => [x.id, x.tier]))
    for (const ti of titlesOf(now)) if ((had.get(ti.id) || 0) < ti.tier) out.push(`🏅 ${tag(p.jid)} débloque le titre *${ti.name}* !`)
  }
  return out
}

// Paris des spectateurs (suspect + camp) : enregistrés, annoncés en quelques lignes (gagnants, perdants, nouveau palier « Œil de lynx »).
// Retourne { lines, jids } : les lignes d'annonce et les spectateurs à mentionner.
const resolveBets = (key, g, winner) => {
  const list = [
    ...[...(g.bets || [])].map(([n, b]) => ({ num: n, jid: b.jid, target: b.target, hit: g.imposters.some((p) => p.num === b.target), kind: 'imposteur' })),
    ...[...(g.campBets || [])].map(([n, b]) => ({ num: n, jid: b.jid, target: b.side, hit: b.side === winner, kind: 'camp' })),
  ]
  if (!list.length) return { lines: [], jids: [] }
  const before = seerStreaks(key)
  recordBets(key, g.gameId, list)
  const after = seerStreaks(key)
  const out = []

  const suspects = list.filter((b) => b.kind === 'imposteur')
  const right = suspects.filter((b) => b.hit)
  if (suspects.length) {
    const wrong = suspects.length - right.length
    out.push(
      right.length
        ? `🔮 *Voyant${right.length > 1 ? 's' : ''}* : ${right.map((b) => tag(b.jid)).join(', ')} ${right.length > 1 ? 'avaient' : 'avait'} flairé l’imposteur !${wrong ? ` (${count(wrong, 'pari raté', 'paris ratés')})` : ''}`
        : `🔮 ${count(suspects.length, 'spectateur a parié', 'spectateurs ont parié')} sur l’imposteur : personne n’a vu clair cette fois !`
    )
  }
  const camps = list.filter((b) => b.kind === 'camp')
  const good = camps.filter((b) => b.hit)
  if (camps.length) {
    const label = winner === 'civils' ? 'les civils' : ie(g, 'l’imposteur', 'les imposteurs')
    out.push(good.length ? `🎲 Bon camp (${label}) : ${good.map((b) => tag(b.jid)).join(', ')} !` : `🎲 ${count(camps.length, 'spectateur avait misé', 'spectateurs avaient misé')} sur l’autre camp… ${label} l’emportent.`)
  }
  const jids = [...new Set(list.filter((b) => b.hit).map((b) => b.jid))] // à mentionner dans le bilan

  // Nouveau palier « Œil de lynx » (3, 5, 10 bonnes devinettes d'affilée)
  const seen = new Set()
  for (const b of list) {
    if (seen.has(b.num)) continue
    seen.add(b.num)
    const was = lynxTier(before.get(b.num)?.best || 0)
    const now = lynxTier(after.get(b.num)?.best || 0)
    if (now && (!was || now.tier > was.tier)) {
      out.push(`${now.icon} ${tag(b.jid)} débloque le titre *Œil de lynx* : ${now.tier} bonnes devinettes d’affilée !`)
      if (!jids.includes(b.jid)) jids.push(b.jid)
    }
  }
  return { lines: out, jids }
}

// Texte de repli : total de points des participants après la partie
const totalsText = (g, totals) => {
  const list = g.players.filter((p) => totals.has(p.num)).sort((a, b) => totals.get(b.num) - totals.get(a.num))
  return list.length ? `\n\n📊 *Total des points*\n${list.map((p) => `▫️ ${tag(p.jid)} — ${count(totals.get(p.num), 'pt')}`).join('\n')}` : ''
}

// Retour après une longue absence (plus de RETURN_DAYS jours, au moins 3 parties jouées avant) : un petit mot, 2 au maximum
export const RETURN_DAYS = 14
export const returnNews = (players, seen, now = Date.now()) =>
  players
    .map((p) => ({ p, s: seen.get(p.num) }))
    .filter((x) => x.s && x.s.games >= 3 && now - x.s.ts > RETURN_DAYS * 86400000)
    .sort((a, b) => a.s.ts - b.s.ts)
    .slice(0, 2)
    .map(({ p, s }) => `👋 Content de te revoir ${tag(p.jid)} ! ${Math.floor((now - s.ts) / (7 * 86400000))} semaines sans partie : ta série de semaines repart d’ici.`)

// Une annonce de fin de partie qui plante (défi, titre, style…) ne doit pas faire disparaître les autres : chacune est isolée.
const safely = (label, fn, fallback = []) => {
  try {
    return fn()
  } catch (e) {
    console.error(`[imposteur] annonce « ${label} » impossible :`, e.message)
    return fallback
  }
}

// Fin de partie : points, classement, révélation des mots, récap. winner = 'civils' | 'imposteur'
export const conclude = async (key, winner, reason, extraMentions = [], viaGuess = false) => {
  const g = getGame(key)
  if (!g) return
  const rows = finalizeScores(g, winner, viaGuess)
  endGame(g)
  saveRematch(g) // pour /revanche
  let news = []
  let seers = [] // spectateurs ayant deviné juste : mentionnés dans le bilan
  const totals = new Map() // numéro → total de points après la partie
  try {
    const before = groupStats(key)
    const recordsBefore = groupRecords(key)
    const seen = lastSeen(key, g.players.map((p) => p.num)) // avant l'enregistrement : qui revient après une longue absence ?
    recordGame(key, g.gameId, rows.map((r) => ({ ...r, pack: g.pack })))
    if (!g.ejected || ![...g.ejected].some((p) => isImposter(g, p))) recordPair(g.pairHash, winner) // une éjection pour silence ne dit rien sur les mots
    const challenges = safely('défis', () => completeChallenges(key, g.players)) // avant le calcul des titres : « Chasseur de défis »
    const after = groupStats(key)
    for (const r of rows) if (after.has(r.num)) totals.set(r.num, after.get(r.num).points)
    const won = new Set(rows.filter((r) => r.won).map((r) => r.num))
    const broken = safely('records', () => brokenRecords(recordsBefore, groupRecords(key)).slice(0, 2).map((r) => `🏛️ *Nouveau record* — ${r.title} : ${r.holders.map((h) => tag(h.jid)).join(' & ')} (${r.text}), l’ancien était à ${r.previous.value} !`))
    const bonds = safely('rivalités', () => relationNews(key, g.players, g.gameId, won)) // rivalités et duos complices
    const styles = safely('styles', () => styleNews(key, g.players, after))
    const levels = safely('niveaux', () =>
      levelUps(g.players, before, after)
        .slice(0, 3)
        .map((l) => `🆙 ${tag(l.p.jid)} passe *niveau ${l.to}* — ${l.name} !${l.to === 20 ? ' Prestige possible : */prestige*' : ''}`)
    )
    const bets = safely('paris', () => resolveBets(key, g, winner), { lines: [], jids: [] })
    seers = bets.jids
    const moment = safely('moment fort', () => momentFort(g, winner, viaGuess), null)
    const welcome = safely('retours', () => returnNews(g.players, seen))
    const titles = safely('titres', () => progress(g, before, after))
    news = [...welcome, ...(moment ? [moment] : []), ...titles, ...challenges, ...broken, ...bonds, ...levels, ...styles, ...bets.lines]
  } catch (e) {
    console.error('[imposteur] enregistrement des scores impossible :', e.message)
  }

  const pts = gameLines(g)
  const imps = g.imposters.map((p) => tag(p.jid)).join(', ')
  const mentions = [...g.imposters.map((p) => p.jid), ...jidsOf(g), ...extraMentions, ...seers]
  const winLine = winner === 'civils' ? `🎉 *Les civils gagnent !*` : `🥷 *${ie(g, 'L’imposteur gagne', 'Les imposteurs gagnent')} !*`
  const bilan = `${winLine}\n${host(winner === 'civils' ? 'civilsWin' : 'imposterWin')}\n${reason}\n\n${ie(g, '🥷 Imposteur', '🥷 Imposteurs')} : ${imps}\n${getMode(g.mode).reveal(g)}`
  const recap = `📜 *Récap des indices*\n${gameRecap(g)}`
  const newsText = news.length ? `\n\n${news.join('\n')}` : ''
  const commands = `${newsText}\n\n🏆 *${P}imposteur top* : classement • *${P}imposteur stats* : tes stats • *${P}imposteur records* : panthéon • *${P}imposteur revanche* : mêmes joueurs • Rejouer : *${P}imposteur*`

  await typing(key, 1500)
  // Bilan en image (vainqueur, imposteurs, mots, points, classement), puis les indices et les commandes en texte.
  // Sans image : tout le bilan tient en un seul message texte, comme avant.
  const { image } = await sayVisual(key, {
    svg: () => summarySvg(g, winner, reason, totals),
    caption: `🏁 *FIN DE PARTIE*\n\n${bilan}`,
    fallback: `🏁 *FIN DE PARTIE*\n\n${bilan}` + (pts.length ? `\n\n🏅 *Points de la partie*\n${pts.join('\n')}` : '') + totalsText(g, totals) + `\n\n${recap}${commands}`,
    mentions,
  })
  if (image) return say(key, `${recap}${commands}`, [...jidsOf(g), ...seers])
}
