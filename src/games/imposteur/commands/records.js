// /records : le panthéon du groupe (records à vie : série, score, bluff, flair, MVP…), en image avec texte de secours.
import { say } from '../whatsapp/messenger.js'
import { sayVisual } from '../render/svg.js'
import { recordsSvg } from '../render/records.js'
import { config } from '../config.js'
import { tag } from '../core/utils.js'
import { groupRecords } from '../storage/records.js'

export default {
  name: 'records',
  aliases: ['record', 'pantheon', 'panthéon'],
  async run({ chat }) {
    const P = config.prefix
    const records = groupRecords(chat)
    if (!records.length) return say(chat, `🏛️ Le panthéon est vide : jouez quelques parties, les premiers records arrivent vite ! (${P}imposteur)`)
    const jids = [...new Set(records.flatMap((r) => r.holders.map((h) => h.jid)))]
    const lines = records.map((r) => `🏆 *${r.title}* : ${r.holders.map((h) => tag(h.jid)).join(' & ')} — ${r.text}`)
    await sayVisual(chat, {
      svg: () => recordsSvg(records),
      caption: `🏛️ *Panthéon du groupe* — les records à vie\n${P}imposteur top : la semaine • ${P}imposteur stats : ton profil`,
      fallback: `🏛️ *Panthéon du groupe*\n\n${lines.join('\n')}`,
      mentions: jids,
    })
  },
}
