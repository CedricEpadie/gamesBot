// Test de fumée du rendu RÉEL (sharp + polices) des DEUX jeux : à lancer dans l’image Docker ou sur le serveur.
//   node scripts/smoke.js
// Génère des cartes de l’Imposteur et du Loup-Garou avec des pseudos exotiques, et vérifie que ce sont de vrais JPEG.
// (Les tests unitaires utilisent un faux « sharp » : ce script est le seul qui vérifie le vrai rendu.)
await import('../src/core/fonts.js') // avant sharp
const { core } = await import('../src/config.js')
const { canRender, svgToJpeg } = await import('../src/games/imposteur/render/svg.js')
const { cardSvg } = await import('../src/games/imposteur/render/card.js')
const { profileSvg } = await import('../src/games/imposteur/render/profile.js')
const { rankingSvg } = await import('../src/games/imposteur/render/ranking.js')

if (!canRender()) {
  console.error('❌ sharp indisponible : les images ne pourront pas être générées.')
  process.exit(1)
}
const names = ['𝔻𝔼ℕ𝔼𝕄 𝕊𝕋𝕐𝕃𝔼', '小明 ♥', 'مرحبا', 'ᏃᎾᎢ ༺ཌ', '🔥😎 Roi']
const stats = { games: 9, wins: 5, points: 17, asImposter: 3, impWins: 1, civGames: 6, civWins: 4, streak: 2, bestStreak: 3, rank: 1, players: 5, form: [{ won: true, role: 'civil' }, { won: false, role: 'imposteur' }], name: names[0] }
const { bigCard, listCard } = await import('../src/games/loup/cards/render.js')
const { loadNameAssets, loadEmoji } = await import('../src/games/loup/cards/assets.js')
const { ROLES, ROLE_ORDER } = await import('../src/games/loup/game/roles.js')
loadNameAssets()
loadEmoji()
const rows = names.map((name, i) => ({ num: `1${i}`, name, points: 9 - i, wins: 3, games: 5 }))
const jobs = {
  carte: cardSvg({ title: 'TU ES CIVIL', color: '#3ddc97', category: 'Catégorie : Foot', big: 'Real Madrid', lines: ['Donne un indice en un mot.'] }),
  profil: profileSvg(stats, names[1]),
  classement: rankingSvg(rows),
}
// Loup-Garou : ces fonctions produisent directement le JPEG
const loupJobs = {
  'loup : carte de rôle': () => bigCard({ role: ROLE_ORDER[0], title: ROLES[ROLE_ORDER[0]].label, subtitle: ROLES[ROLE_ORDER[0]].camp, lines: ROLES[ROLE_ORDER[0]].lines }),
  'loup : liste de joueurs': () => listCard({ role: 'garde', title: 'TEST', subtitle: 'pseudos exotiques', items: names.map((name, i) => ({ name, num: `000${i}` })), notes: ['ok'] }),
}
let bad = 0
for (const [name, svg] of Object.entries(jobs)) {
  const jpeg = await svgToJpeg(svg)
  const ok = jpeg.length > 5000 && jpeg[0] === 0xff && jpeg[1] === 0xd8
  console.log(`${ok ? '✅' : '❌'} ${name} : ${Math.round(jpeg.length / 1024)} Ko`)
  if (!ok) bad++
}
for (const [name, make] of Object.entries(loupJobs)) {
  const jpeg = await make()
  const ok = jpeg.length > 5000 && jpeg[0] === 0xff && jpeg[1] === 0xd8
  console.log(`${ok ? '✅' : '❌'} ${name} : ${Math.round(jpeg.length / 1024)} Ko`)
  if (!ok) bad++
}
console.log(`Polices : ${process.env.FONTCONFIG_FILE ? 'configuration privée active' : 'configuration du système'} • DATA_DIR=${core.dataDir}`)
process.exit(bad ? 1 : 0)
