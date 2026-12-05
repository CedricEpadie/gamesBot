// Panthéon du groupe en image : un record par ligne (titre, détenteur, valeur).
import { cleanName } from '../game/players.js'
import { C, W } from './theme.js'
import { canvas, heading, t, rect, badge } from './kit.js'

const holderText = (holders) => holders.map((h) => cleanName(h.name) || `+${h.num}`).join(' & ')

// records = [{ title, text, value, holders }]
export const recordsSvg = (records) => {
  let y = 160
  let body = heading('PANTHÉON', 'Les records à vie du groupe', C.gold, { y: 80 })
  records.forEach((r, i) => {
    body +=
      rect(36, y, W - 72, 112, { r: 20, fill: i % 2 ? C.panel : C.panel2 }) +
      badge(82, y + 56, 26, String(i + 1), { fill: i === 0 ? C.gold : C.line, color: i === 0 ? C.bg : C.text, size: 26 }) +
      t(130, y + 38, r.title.toUpperCase(), { size: 22, weight: 'bold', fill: C.gold, maxW: W - 130 - 48 }) +
      t(130, y + 76, holderText(r.holders), { size: 32, weight: 'bold', maxW: W - 130 - 48, minSize: 22 }) +
      t(130, y + 102, r.text, { size: 22, fill: C.muted, maxW: W - 130 - 48 })
    y += 124
  })
  return canvas(y + 14, C.gold, body)
}
