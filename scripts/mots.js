// npm run mots : les paires de mots les plus déséquilibrées (trop faciles pour les civils ou pour l'imposteur).
// Le bot les tire déjà moins souvent ; ce rapport sert à les remplacer ou les corriger dans les packs.
const { pairsFor } = await import('../src/games/imposteur/content/packs.js')
const { pairHash } = await import('../src/games/imposteur/game/words.js')
const { balanceReport, baseRate } = await import('../src/games/imposteur/game/balance.js')
const byHash = new Map(pairsFor([]).map((x) => [pairHash(x.id), x]))
const list = balanceReport(25)
if (!list.length) console.log('Pas encore assez de parties par paire (8 minimum) pour établir un rapport.')
else {
  console.log(`Victoires de l'imposteur en moyenne : ${Math.round(baseRate() * 100)} %\n`)
  for (const r of list) {
    const x = byHash.get(r.hash)
    const sens = r.rate > r.base ? 'trop facile pour l’imposteur' : 'trop facile pour les civils'
    console.log(`${String(Math.round(r.rate * 100)).padStart(3)} %  ${String(r.games).padStart(3)} parties  poids ${r.weight.toFixed(2)}  ${x ? `${x.a} / ${x.b}  (${x.cat})` : r.hash}  — ${sens}`)
  }
}
process.exit(0)
