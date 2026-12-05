// /versus @joueur  : te compare à ce joueur ; /versus @a @b : compare deux joueurs. Carte de duel (image) + texte de secours.
// Statistiques depuis le début ; « /versus semaine @joueur » compare les statistiques de la semaine (le face-à-face reste sur tout l'historique).
import { say } from '../whatsapp/messenger.js'
import { sayVisual } from '../render/svg.js'
import { versusSvg, compare } from '../render/versus.js'
import { config } from '../config.js'
import { num, tag } from '../core/utils.js'
import { groupStats, withPeers, weekKey, weekLabel, weekWindow } from '../storage/scores.js'
import { styleClash } from '../game/stylematch.js'
import { packDuel, packName } from '../storage/packstats.js'
import { headToHead, duelVotes } from '../storage/relations.js'

export default {
  name: 'versus',
  aliases: ['vs', 'duel', 'comparer'],
  async run({ chat, me, mentioned, rest }) {
    const P = config.prefix
    const week = rest.some((w) => ['semaine', 'week'].includes(w))
    const jids = [...new Set(mentioned)]
    if (!jids.length || jids.length > 2) return say(chat, `⚔️ *Duel* : *${P}imposteur versus @joueur* te compare à lui, *${P}imposteur versus @a @b* compare deux joueurs.\nAjoute *semaine* pour les stats de la semaine.`)
    const [ja, jb] = jids.length === 1 ? [me.jid, jids[0]] : jids
    const A = num(ja)
    const B = num(jb)
    if (A === B) return say(chat, `😄 Se comparer à soi-même, c’est facile : tu gagnes toujours ! Mentionne quelqu’un d’autre.`, [ja])

    const key = weekKey()
    const all = groupStats(chat, week ? weekWindow(key) : {})
    const career = week ? groupStats(chat) : all
    const a = withPeers(all, A)
    const b = withPeers(all, B)
    if (!a || !b) {
      const missing = [!a && ja, !b && jb].filter(Boolean)
      return say(chat, `⚔️ ${missing.map(tag).join(' et ')} ${missing.length > 1 ? 'n’ont' : 'n’a'} pas ${week ? 'joué cette semaine' : 'encore terminé de partie ici'}, pas de duel possible.`, missing)
    }
    a.career = withPeers(career, A)
    b.career = withPeers(career, B)
    const h = headToHead(chat, A, B)
    const v = duelVotes(chat, A, B)
    const h2h = { ...h, ...v }
    const pd = packDuel(chat, A, B)
    const packLine = pd && (pd.aRate === pd.bRate ? null : `📦 Sur ${packName(pd.pack)}, ${tag(pd.aRate > pd.bRate ? ja : jb)} gagne ${Math.max(pd.aRate, pd.bRate)} % contre ${Math.min(pd.aRate, pd.bRate)} %`)
    if (pd) h2h.pack = { name: packName(pd.pack, { emoji: false }), aRate: pd.aRate, bRate: pd.bRate }
    const cmp = compare(a, b)
    const lines = cmp.rows.map((r) => `${r.win === 'a' ? '🔵' : r.win === 'b' ? '🔴' : '⚪'} ${r.label.toLowerCase()} : ${r.a} — ${r.b}`)
    const verdict = cmp.aWins === cmp.bWins ? 'Égalité parfaite !' : `Avantage : ${tag(cmp.aWins > cmp.bWins ? ja : jb)} (${Math.max(cmp.aWins, cmp.bWins)} ${Math.max(cmp.aWins, cmp.bWins) > 1 ? 'lignes' : 'ligne'} sur ${cmp.rows.length})`
    const clash = styleClash(a.career || a, b.career || b)
    const text =
      `⚔️ *Duel* ${tag(ja)} 🆚 ${tag(jb)} — ${week ? `semaine ${weekLabel(key)}` : 'depuis le début'}\n\n${lines.join('\n')}\n\n` +
      `🗳️ Votes l’un contre l’autre : ${v.aToB} — ${v.bToA}\n🥊 Quand ils s’affrontent : ${h.aWinsVs} — ${h.bWinsVs} (${h.versus} parties)\n🤝 Même équipe : ${h.sameTeamWins}/${h.sameTeam} victoires${packLine ? `\n${packLine}` : ''}${clash ? `\n\n${clash}` : ''}\n\n🏁 ${verdict}`
    await sayVisual(chat, {
      svg: () => versusSvg(a, b, h2h, { period: week ? 'week' : 'global', label: weekLabel(key) }),
      caption: `⚔️ *Duel* ${tag(ja)} 🆚 ${tag(jb)}${packLine ? `\n${packLine}` : ''}${clash ? `\n${clash}` : ''}\n🏁 ${verdict}`,
      fallback: text,
      mentions: [ja, jb],
    })
  },
}
