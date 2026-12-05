// 👑 Le Maire : élu au jour 1, voix double, tranche les égalités, désigne son successeur s’il meurt.
import { P, MAYOR, MAYOR_ELECTION_SECONDS, MAYOR_TIE_SECONDS, MAYOR_SUCCESSION_SECONDS } from '../config.js'
import { say, sendInfoCard, sendText } from '../whatsapp/messaging.js'
import { escRe, num, onCooldown, pick, sleep, tag } from '../utils.js'
import { alive, jidsOf, listOf, living } from './players.js'
import { askPick } from './prompts.js'
import { finishStep, waitStep } from './timers.js'
import { tell } from './narrator.js'
import { listCard } from '../cards/render.js'

// Phases pendant lesquelles on vote en mentionnant (@) un joueur : élection du maire et vote du village
export const isVotePhase = (g) => g.phase === 'vote' || g.phase === 'mayor'

// Poids d’une voix : le maire compte double
export const voteWeight = (g, voter) => (g.mayor && g.mayor === voter ? 2 : 1)

// Décompte pondéré : Map(suspect → nombre de voix)
export const tally = (g) => {
  const counts = new Map()
  for (const [voter, target] of g.votes) counts.set(target, (counts.get(target) || 0) + voteWeight(g, voter))
  return counts
}

export const leaders = (counts) => {
  const max = Math.max(...counts.values())
  return [...counts.entries()].filter(([, c]) => c === max).map(([p]) => p)
}

const crown = (g, p) => {
  g.mayor = p
  p.wasMayor = true
}

// Élection du maire (jour 1) : on vote en mentionnant le candidat, on peut voter pour soi
export const electMayor = async (g) => {
  if (!MAYOR || g.mayor || !alive(g)) return
  g.phase = 'mayor'
  g.votes = new Map()
  const voters = living(g)
  g.voteList = voters // la liste numérotée affichée : permet « /loup vote 3 »
  await say(
    g.key,
    `👑 *ÉLECTION DU MAIRE*\n${tell('mayorElection')}\n\n👥 *Joueurs en vie*\n${voters.map((p, i) => `${i + 1}. ${tag(p.jid)}`).join('\n')}\n\n` +
      `👉 Pour voter : *mentionne (@)* ton candidat, ou tape *${P}loup vote 3* (numéro de la liste).\n` +
      `🙋 *Voter pour toi-même* : tape *${P}loup vote moi*\n` +
      `👑 Le maire a *2 voix*, *tranche les égalités* et choisit son successeur s’il meurt.\n⏱️ *${MAYOR_ELECTION_SECONDS} s*`,
    jidsOf(voters)
  )
  await waitStep(g, MAYOR_ELECTION_SECONDS, {
    marks: [30, 10],
    tick: (m) => {
      const pending = living(g).filter((p) => !g.votes.has(p))
      return say(g.key, `⏳ Élection : *${m} s* — ${g.votes.size}/${voters.length} vote(s).\n🕐 Reste à voter : ${listOf(pending)}`, jidsOf(pending))
    },
  })
  if (!alive(g)) return

  const counts = tally(g)
  let winner
  let phrase = 'mayorElected'
  if (!counts.size) {
    winner = pick(voters)
    phrase = 'mayorRandom'
  } else {
    const top = leaders(counts)
    winner = pick(top)
    if (top.length > 1) phrase = 'mayorTieElect'
  }
  crown(g, winner)
  g.votes = new Map()
  await say(g.key, `👑 *NOUVEAU MAIRE*\n${tell(phrase, { player: tag(winner.jid) })}\n\n✨ Sa voix compte *double* et il *tranche les égalités*.`, [winner.jid])
  await sleep(2000)
}

// Égalité au vote du village : le maire tranche (en privé). Sans réponse, le sort décide.
// Retourne le joueur à éliminer, ou null s’il n’y a pas de maire en vie (personne n’est alors éliminé).
export const mayorBreaksTie = async (g, tied) => {
  const mayor = g.mayor
  if (!MAYOR || !mayor?.alive) return null
  g.phase = 'tie'
  await say(
    g.key,
    `⚖️ *ÉGALITÉ !*\n${tell('tieAnnounce')}\n👑 Le maire ${tag(mayor.jid)} doit trancher entre : ${listOf(tied)}\n⏱️ *${MAYOR_TIE_SECONDS} s*`,
    [mayor.jid, ...jidsOf(tied)]
  )
  let chosen = null
  await askPick(g, mayor, {
    role: mayor.role,
    title: 'TRANCHE !',
    subtitle: `Égalité • ${MAYOR_TIE_SECONDS} s`,
    items: tied,
    notes: ['Tu es le maire : réponds avec le numéro', 'du joueur à éliminer.'],
    onPick: (t) => {
      chosen = t
      finishStep(g)
    },
  })
  await waitStep(g, MAYOR_TIE_SECONDS, { marks: [10], tick: () => sendText([mayor.dm, mayor.jid], '⏳ Plus que 10 secondes pour trancher !') })
  g.prompts.clear()
  if (!alive(g)) return null
  const victim = chosen || pick(tied)
  await say(g.key, tell(chosen ? 'tieMayorChose' : 'tieRandom', { mayor: tag(mayor.jid), player: tag(victim.jid) }), [mayor.jid, victim.jid])
  await sleep(1500)
  return victim
}

// Le maire est mort : il désigne son successeur EN PUBLIC, comme le chasseur tire sa dernière balle. La carte de choix est postée dans
// le groupe principal, il répond dans le groupe (numéro ou @mention) et tout le monde voit son vote. Sans réponse, le sort décide.
const SUCCESSION_REPLY = new RegExp(`^(?:${escRe(P)}\\s*(?:loup|loups|lg)\\s+)?(?:(?:successeur|succ|vote|choix)\\s+)?(\\d{1,2})$`, 'i')

// Appelé pour chaque message du maire mort pendant la succession ; retourne true si le message a été pris en compte
// (sinon : simple bavardage, traité comme un message de mort et supprimé)
export const handleSuccessionReply = async (g, text, mentioned = []) => {
  const sp = g.successionPick
  if (!sp || g.phase !== 'succession') return false
  let target = null
  if (mentioned.length === 1) {
    target = sp.heirs.find((h) => h.ids.has(num(mentioned[0]))) || null
  } else {
    const m = SUCCESSION_REPLY.exec(text.trim())
    if (!m) return false
    target = sp.heirs[Number(m[1]) - 1] || null
  }
  if (!target) {
    if (!onCooldown(`succession-hint:${g.key}`, 4)) await say(g.key, `⛔ ${tag(sp.old.jid)} : choix invalide. Réponds avec un numéro entre *1* et *${sp.heirs.length}* (voir la carte).`, [sp.old.jid])
    return true
  }
  sp.chosen = target
  finishStep(g)
  return true
}

export const succeedMayor = async (g) => {
  const old = g.mayor
  if (!MAYOR || !old || old.alive) return
  const heirs = living(g)
  if (!heirs.length) return
  g.phase = 'succession'
  g.mayor = null
  g.successionPick = { old, heirs, chosen: null }
  const caption =
    `${tell('mayorDies', { player: tag(old.jid) })}\n\n` +
    `🎯 ${tag(old.jid)}, désigne ton successeur *ici, dans le groupe* : réponds par son *numéro* (ou mentionne-le avec @). Tout le monde verra ton choix.\n⏱️ *${MAYOR_SUCCESSION_SECONDS} s*`
  const fallback = `${caption}\n\n${heirs.map((p, i) => `${i + 1}. ${tag(p.jid)}`).join('\n')}`
  await sendInfoCard(
    g.key,
    // thème neutre (« villageois ») : la carte est publique, elle ne doit pas révéler le rôle du maire si les rôles des morts sont cachés
    () =>
      listCard({
        role: 'villageois',
        title: 'TON SUCCESSEUR',
        subtitle: `Le maire est mort • ${MAYOR_SUCCESSION_SECONDS} s`,
        items: heirs,
        notes: ['Réponds dans le groupe avec le numéro du joueur', 'qui portera l’écharpe de maire.', 'Tout le monde verra ton choix.'],
      }),
    fallback,
    { caption, mentions: [old.jid], fallbackMentions: [old.jid, ...jidsOf(heirs)] }
  )
  await waitStep(g, MAYOR_SUCCESSION_SECONDS, { marks: [10], tick: () => say(g.key, `⏳ ${tag(old.jid)} : plus que 10 secondes pour désigner ton successeur !`, [old.jid]) })
  const chosen = g.successionPick?.chosen || null
  g.successionPick = null
  if (!alive(g)) return
  const heir = chosen || pick(heirs)
  crown(g, heir)
  await say(g.key, tell(chosen ? 'mayorSuccessor' : 'mayorSuccessorRandom', { from: tag(old.jid), player: tag(heir.jid) }), [old.jid, heir.jid])
  await sleep(1500)
}
