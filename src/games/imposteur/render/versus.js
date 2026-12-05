// Carte de duel : deux joueurs côte à côte (statistiques, style), puis le face-à-face (votes, équipe, affrontements).
import { cleanName } from '../game/players.js'
import { styleOf } from '../game/titles.js'
import { C, W } from './theme.js'
import { canvas, heading, t, rect, badge, section, clip } from './kit.js'

const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) : null)
const nameOf = (s) => clip(cleanName(s.name) || `+${s.num}`, 20)

// Lignes de comparaison : value = nombre comparé (null = pas de donnée), text = affichage
const ROWS = [
  { label: 'PARTIES', of: (s) => ({ value: s.games, text: String(s.games) }) },
  { label: 'VICTOIRES', of: (s) => ({ value: pct(s.wins, s.games), text: `${s.wins} · ${pct(s.wins, s.games)} %` }) },
  { label: 'POINTS', of: (s) => ({ value: s.points, text: String(s.points) }) },
  { label: 'EN IMPOSTEUR', of: (s) => ({ value: pct(s.impWins, s.asImposter), text: s.asImposter ? `${s.impWins}/${s.asImposter} · ${pct(s.impWins, s.asImposter)} %` : '—' }) },
  { label: 'EN CIVIL', of: (s) => ({ value: pct(s.civWins, s.civGames), text: s.civGames ? `${s.civWins}/${s.civGames} · ${pct(s.civWins, s.civGames)} %` : '—' }) },
  { label: 'VOTES JUSTES', of: (s) => ({ value: pct(s.rightVotes, s.rightVotes + s.wrongVotes), text: s.rightVotes + s.wrongVotes ? `${pct(s.rightVotes, s.rightVotes + s.wrongVotes)} %` : '—' }) },
  { label: 'MEILLEURE SÉRIE', of: (s) => ({ value: s.bestStreak, text: String(s.bestStreak) }) },
  { label: 'MVP DE LA SEMAINE', of: (s) => ({ value: s.champSeasons || 0, text: String(s.champSeasons || 0) }) },
]

// Compare les deux joueurs ligne par ligne : { rows: [{ label, a, b, win: 'a' | 'b' | null }], aWins, bWins }
export const compare = (a, b) => {
  let aWins = 0
  let bWins = 0
  const rows = ROWS.map((r) => {
    const x = r.of(a)
    const y = r.of(b)
    let win = null
    if (x.value !== null && y.value !== null && x.value !== y.value) win = x.value > y.value ? 'a' : 'b'
    if (win === 'a') aWins++
    if (win === 'b') bWins++
    return { label: r.label, a: x.text, b: y.text, win }
  })
  return { rows, aWins, bWins }
}

// a, b = statistiques (avec `peers` pour le style) ; h2h = { aToB, bToA, together, sameTeam, sameTeamWins, versus, aWinsVs, bWinsVs }
export const versusSvg = (a, b, h2h, { period = 'global', label = '' } = {}) => {
  const cmp = compare(a, b)
  let y = 160
  let body = heading('DUEL', period === 'week' ? `Semaine ${label}` : 'Depuis le début', C.gold, { y: 80 })
  const pw = (W - 72 - 70) / 2
  const xa = 36
  const xb = W - 36 - pw
  for (const [x, s, col] of [[xa, a, C.blue], [xb, b, C.red]]) {
    const st = styleOf(s.career || s)
    body += rect(x, y, pw, 112, { r: 20, fill: C.panel2 }) + t(x + pw / 2, y + 48, nameOf(s), { size: 32, weight: 'bold', anchor: 'middle', maxW: pw - 32, minSize: 20, fill: col }) + t(x + pw / 2, y + 86, `« ${st.nickname} »`, { size: 22, anchor: 'middle', fill: C.gold, maxW: pw - 32, minSize: 16 })
  }
  body += badge(W / 2, y + 56, 30, 'VS', { fill: C.gold, color: C.bg, size: 22 })
  y += 136

  cmp.rows.forEach((r, i) => {
    body +=
      rect(36, y, W - 72, 56, { r: 14, fill: i % 2 ? C.panel : C.panel2 }) +
      t(W / 2, y + 36, r.label, { size: 18, weight: 'bold', fill: C.muted, anchor: 'middle' }) +
      t(36 + 200, y + 38, r.a, { size: 26, weight: 'bold', anchor: 'middle', fill: r.win === 'a' ? C.gold : C.text, maxW: 250, minSize: 16 }) +
      t(W - 36 - 200, y + 38, r.b, { size: 26, weight: 'bold', anchor: 'middle', fill: r.win === 'b' ? C.gold : C.text, maxW: 250, minSize: 16 })
    y += 60
  })
  y += 40

  // Face-à-face
  body += section(y, 'FACE À FACE', C.gold)
  y += 40
  const total = h2h.aToB + h2h.bToA
  body += rect(36, y, W - 72, 128, { r: 18, fill: C.panel })
  body += t(W / 2, y + 30, 'VOTES L’UN CONTRE L’AUTRE', { size: 18, weight: 'bold', fill: C.muted, anchor: 'middle' })
  body += t(64, y + 80, String(h2h.aToB), { size: 48, weight: 'bold', fill: C.blue }) + t(W - 64, y + 80, String(h2h.bToA), { size: 48, weight: 'bold', fill: C.red, anchor: 'end' })
  const bw = W - 72 - 300
  const bx = 36 + 150
  const fa = total ? h2h.aToB / total : 0.5
  body += rect(bx, y + 96, bw, 14, { r: 7, fill: C.red }) + rect(bx, y + 96, Math.max(14, bw * fa), 14, { r: 7, fill: C.blue })
  body += t(W / 2, y + 74, total ? (h2h.aToB === h2h.bToA ? 'égalité parfaite' : `${nameOf(h2h.aToB > h2h.bToA ? a : b)} accuse plus`) : 'jamais voté l’un contre l’autre', { size: 20, fill: C.muted, anchor: 'middle', maxW: 330, minSize: 14 })
  y += 148

  body += rect(36, y, W - 72, 100, { r: 18, fill: C.panel2 })
  body += t(W / 2, y + 30, 'QUAND ILS S’AFFRONTENT (UN IMPOSTEUR, L’AUTRE CIVIL)', { size: 18, weight: 'bold', fill: C.muted, anchor: 'middle', maxW: W - 120, minSize: 12 })
  body += t(64, y + 78, String(h2h.aWinsVs), { size: 44, weight: 'bold', fill: C.blue }) + t(W - 64, y + 78, String(h2h.bWinsVs), { size: 44, weight: 'bold', fill: C.red, anchor: 'end' })
  body += t(W / 2, y + 76, h2h.versus ? `${h2h.versus} ${h2h.versus > 1 ? 'parties' : 'partie'} · victoires de chacun` : 'jamais face à face', { size: 20, fill: C.muted, anchor: 'middle', maxW: 400, minSize: 14 })
  y += 120

  body += rect(36, y, W - 72, 84, { r: 18, fill: C.panel })
  body += t(W / 2, y + 30, 'DANS LA MÊME ÉQUIPE', { size: 18, weight: 'bold', fill: C.muted, anchor: 'middle' })
  body += t(W / 2, y + 66, h2h.sameTeam ? `${h2h.sameTeamWins} ${h2h.sameTeamWins > 1 ? 'victoires' : 'victoire'} sur ${h2h.sameTeam} ${h2h.sameTeam > 1 ? 'parties' : 'partie'} côte à côte` : 'jamais dans la même équipe', { size: 26, weight: 'bold', anchor: 'middle', maxW: W - 120, minSize: 16 })
  y += 108

  // Pack où l'écart est le plus grand
  if (h2h.pack) {
    body += rect(36, y, W - 72, 84, { r: 18, fill: C.panel })
    body += t(W / 2, y + 30, `PACK ${clip(h2h.pack.name, 18).toUpperCase()}`, { size: 18, weight: 'bold', fill: C.muted, anchor: 'middle', maxW: W - 120 })
    body += t(64, y + 68, `${h2h.pack.aRate} %`, { size: 34, weight: 'bold', fill: C.blue }) + t(W - 64, y + 68, `${h2h.pack.bRate} %`, { size: 34, weight: 'bold', fill: C.red, anchor: 'end' })
    body += t(W / 2, y + 66, 'de victoires sur ce pack', { size: 20, fill: C.muted, anchor: 'middle' })
    y += 108
  }

  // Verdict
  const verdict = cmp.aWins === cmp.bWins ? 'Égalité parfaite !' : `Avantage : ${nameOf(cmp.aWins > cmp.bWins ? a : b)} (${Math.max(cmp.aWins, cmp.bWins)} ${Math.max(cmp.aWins, cmp.bWins) > 1 ? 'lignes' : 'ligne'} sur ${cmp.rows.length})`
  body += rect(36, y, W - 72, 64, { r: 32, fill: C.gold }) + t(W / 2, y + 42, verdict, { size: 28, weight: 'bold', fill: C.bg, anchor: 'middle', maxW: W - 120, minSize: 16 })
  y += 80
  return canvas(y + 10, C.gold, body)
}
