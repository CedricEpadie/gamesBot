// 📥 Réception des messages : aiguillage vers votes, commandes, privé, groupe des loups
import { normalizeMessageContent } from '@whiskeysockets/baileys'
import { P, COMMAND_WORDS } from '../config.js'
import { escRe } from '../utils.js'
import { senderOf, hasId, findPlayer } from '../game/players.js'
import { games } from '../state.js'
import { wolfGroups, wolfGroupVote, WOLF_VOTE_RE } from '../game/wolfGroup.js'
import { handleHunterReply, silenceDead } from '../game/deaths.js'
import { registerVote } from '../game/day.js'
import { handleSuccessionReply, isVotePhase } from '../game/mayor.js'
import { handlePrivate } from './private.js'
import { handleCommand } from '../commands/index.js'

// ───────── Messages du groupe : votes par mention ou réponse ─────────
const handleGameText = async (chat, me, mentioned) => {
  const g = games.get(chat)
  if (!g || !isVotePhase(g)) return
  const voter = findPlayer(g, me.ids)
  if (!voter || !voter.alive) return
  // Seule une @mention vote, et un seul @ par message (répondre à un message ne vote pas : on discute !)
  if (mentioned.length !== 1) return
  return registerVote(g, voter, mentioned[0])
}

// Compte les messages écrits (texte, hors commandes) par un joueur en vie pendant les phases de discussion :
// sert au surnom « Le Bavard » / « Le Silencieux » (voir style.js). Les morts sont réduits au silence : leurs messages ne passent pas ici.
const TALK_PHASES = new Set(['day', 'vote', 'mayor', 'tie', 'succession', 'hunter'])
const countMessage = (chat, me) => {
  const g = games.get(chat)
  if (!g || !TALK_PHASES.has(g.phase)) return
  const p = findPlayer(g, me.ids)
  if (p?.alive) p.msgs = (p.msgs || 0) + 1
}

// ───────── Réception des messages ─────────
// Le noyau a déjà filtré (diffusions, doublons, écho du bot, groupes autorisés, plafond de groupes) et aiguille ici tout ce qui
// concerne le Loup-Garou : ses commandes, les messages d’un groupe où une partie est en cours, les messages privés (cartes de nuit)
// et ceux des groupes secrets qu’il a créés. Retourne true si le message a été pris en charge.
const CMD_RE = new RegExp(`^${escRe(P)}\\s*(${[...COMMAND_WORDS].join('|')})\\b`, 'i')

export const onMessage = async (m) => {
  const chat = m.key.remoteJid
  const c = normalizeMessageContent(m.message)
  const text = String(c?.conversation || c?.extendedTextMessage?.text || c?.imageMessage?.caption || c?.videoMessage?.caption || '').trim()
  const info = c?.extendedTextMessage?.contextInfo
  const mentioned = info?.mentionedJid || []

  if (wolfGroups.has(chat)) {
    // Groupe secret des loups : seuls les votes (un numéro seul) comptent ; aucune commande ici
    const gw = [...games.values()].find((x) => x.wolfGroup?.jid === chat)
    const mm = gw?.wolfVote && text ? WOLF_VOTE_RE.exec(text) : null
    if (mm) {
      const who = senderOf(m)
      const wolf = who && gw.wolfVote.wolves.find((w) => hasId(w, who.ids))
      if (wolf) await wolfGroupVote(gw, wolf, Number(mm[1]))
    }
    return true
  }
  const isGroup = chat.endsWith('@g.us')

  // Joueur éliminé qui écrit dans le groupe principal (texte, image, vocal, sticker…) : message supprimé
  if (isGroup && !m.key.fromMe) {
    const gm = games.get(chat)
    // Exception : le chasseur qui vient de mourir désigne sa cible dans le groupe (tir public)
    if (gm?.hunterPick && text) {
      const who = senderOf(m)
      if (who && hasId(gm.hunterPick.hunter, who.ids) && (await handleHunterReply(gm, text, mentioned))) return true
    }
    // Exception : le maire qui vient de mourir désigne son successeur dans le groupe (vote public)
    if (gm?.successionPick && text) {
      const who = senderOf(m)
      if (who && hasId(gm.successionPick.old, who.ids) && (await handleSuccessionReply(gm, text, mentioned))) return true
    }
    if (gm && gm.players.some((p) => p.role)) {
      const who = senderOf(m)
      const dead = who && gm.players.find((p) => !p.alive && hasId(p, who.ids))
      if (dead && (await silenceDead(gm, dead, m, text))) return true
    }
  }

  if (!text) return false
  const me = senderOf(m)
  if (!me) return false
  // garde les noms à jour (pour les cartes)
  if (me.name) for (const g of games.values()) {
    const p = findPlayer(g, me.ids)
    if (p) p.name = me.name
  }

  if (!isGroup && !CMD_RE.test(text) && (await handlePrivate(me, text))) return true
  if (text.startsWith(P)) {
    await handleCommand(chat, isGroup, me, text, mentioned)
    return true
  }
  if (isGroup) {
    countMessage(chat, me)
    await handleGameText(chat, me, mentioned)
    return true
  }
  return false
}
