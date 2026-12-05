// Résumé hebdomadaire illustré : UNE carte pour la semaine écoulée (MVP, podium, voyant, rivalité, record battu, récompenses).
import { cleanName } from '../game/players.js'
import { count } from '../game/wording.js'
import { C, W } from './theme.js'
import { canvas, heading, section, t, rect, clip, fit } from './kit.js'

const nameOf = (r) => clip(cleanName(r?.name) || `+${r?.num}`, 16)

// Une tuile des temps forts : petit titre, valeur, détail
const tile = (x, y, w, h, title, main, detail, color) =>
  rect(x, y, w, h, { r: 18, fill: C.panel }) +
  t(x + w / 2, y + 36, title, { size: 21, weight: 'bold', fill: color, anchor: 'middle' }) +
  (main ? t(x + w / 2, y + 86, main, { size: fit(main, w - 28, 32, 20, true), weight: 'bold', anchor: 'middle', maxW: w - 20 }) : t(x + w / 2, y + 86, '—', { size: 32, fill: C.dim, anchor: 'middle' })) +
  t(x + w / 2, y + 120, detail || 'rien cette semaine', { size: 20, fill: C.muted, anchor: 'middle', maxW: w - 20, minSize: 15 })

// data = { label, rows (classement de la semaine), voyant: { name, hits } | null, rivalry: { a, b, aToB, bToA } | null,
//          record: { title, text, holder } | null, awards: [{ name, player, unit }], season: { n, week, weeks, last } | null }
export const weeklySvg = (data) => {
  const { rows, voyant, rivalry, record, awards = [], season } = data
  const mvp = rows[0]
  let y = 160
  let body = heading('RÉSUMÉ DE LA SEMAINE', data.label, C.gold, { y: 80 })

  // MVP
  body +=
    rect(36, y, W - 72, 150, { r: 22, fill: C.panel2, stroke: C.gold, sw: 3 }) +
    `<path d="M-26,16 L-26,-12 L-13,3 L0,-20 L13,3 L26,-12 L26,16 Z" fill="${C.gold}" transform="translate(${W / 2} ${y + 36})"/>` +
    t(W / 2, y + 88, nameOf(mvp), { size: fit(nameOf(mvp), W - 160, 46, 28, true), weight: 'bold', anchor: 'middle', maxW: W - 120 }) +
    t(W / 2, y + 124, `MVP · ${count(mvp.points, 'point')} · ${count(mvp.wins, 'victoire')} sur ${count(mvp.games, 'partie')}`, { size: 24, fill: C.gold, anchor: 'middle', maxW: W - 120 })
  y += 170

  // 2e et 3e places
  rows.slice(1, 3).forEach((r, i) => {
    const medal = i === 0 ? '#c4ccd8' : '#d98b4c'
    body +=
      rect(36, y, W - 72, 52, { r: 16, fill: i % 2 ? C.panel : C.panel2 }) +
      `<circle cx="72" cy="${y + 26}" r="16" fill="${medal}"/>` +
      t(72, y + 34, String(i + 2), { size: 22, weight: 'bold', fill: C.bg, anchor: 'middle' }) +
      t(108, y + 35, nameOf(r), { size: 26, maxW: 420, minSize: 18 }) +
      t(W - 60, y + 35, `${count(r.points, 'pt')} · ${count(r.wins, 'victoire')} / ${count(r.games, 'partie')}`, { size: 21, fill: C.muted, anchor: 'end', maxW: 330, minSize: 15 })
    y += 58
  })
  y += 40

  // Temps forts
  body += section(y, 'TEMPS FORTS', C.blue)
  y += 34
  const tw = (W - 72 - 24) / 3
  body +=
    tile(36, y, tw, 146, 'VOYANT', voyant && nameOf(voyant), voyant && count(voyant.hits, 'bonne devinette', 'bonnes devinettes'), C.blue) +
    tile(36 + tw + 12, y, tw, 146, 'RIVALITÉ', rivalry && `${clip(rivalry.aName, 9)} / ${clip(rivalry.bName, 9)}`, rivalry && `${rivalry.aToB} contre ${rivalry.bToA} votes`, C.red) +
    tile(36 + 2 * (tw + 12), y, tw, 146, 'RECORD BATTU', record && clip(record.title, 22), record && `${record.holder} · ${record.text}`, C.green)
  y += 196

  // Récompenses
  if (awards.length) {
    body += section(y, 'RÉCOMPENSES', C.gold)
    y += 40
    for (const a of awards.slice(0, 5)) {
      body += t(56, y + 8, a.name, { size: 24, weight: 'bold', maxW: 340 }) + t(W - 56, y + 8, `${clip(cleanName(a.player), 16)} · ${a.unit}`, { size: 22, fill: C.muted, anchor: 'end', maxW: 460, minSize: 15 })
      y += 40
    }
    y += 8
  }
  if (season) {
    body += t(W / 2, y + 22, `SAISON ${season.n} · semaine ${season.week} sur ${season.weeks}${season.last ? ' (la dernière)' : ''}`, { size: 22, fill: C.muted, anchor: 'middle', maxW: W - 100, minSize: 15 })
    y += 44
  }
  return canvas(y + 10, C.gold, body)
}
