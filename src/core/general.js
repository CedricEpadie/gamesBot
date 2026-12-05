// Classement général : additionne, pour chaque joueur d’un groupe, les parties et les victoires de TOUS les jeux.
// Chaque jeu garde ses propres statistiques, XP, niveaux et saisons ; ce classement ne fait que les rassembler.
import { allGames } from './registry.js'
import { num } from './utils.js'

const MEDALS = ['🥇', '🥈', '🥉']

// Fusionne les classements des jeux. Chaque jeu fournit standings(chat, { global }) → [{ id, jid?, name, games, wins }].
// Retourne [{ id, name, games, wins, rate, perGame: { loup: { games, wins }, … } }] trié : victoires, taux de victoire, moins de parties.
export const generalStandings = async (chat, { global = false } = {}) => {
  const by = new Map()
  for (const game of allGames()) {
    if (!game.standings) continue
    let rows = []
    try {
      rows = (await game.standings(chat, { global })) || []
    } catch (e) {
      console.warn(`[bot] classement ${game.id} indisponible :`, e.message)
    }
    for (const r of rows) {
      const id = String(r.id || num(r.jid))
      if (!id) continue
      const e = by.get(id) || { id, name: '', games: 0, wins: 0, perGame: {} }
      if (r.name && !e.name) e.name = r.name
      e.games += r.games || 0
      e.wins += r.wins || 0
      e.perGame[game.id] = { games: r.games || 0, wins: r.wins || 0 }
      by.set(id, e)
    }
  }
  return [...by.values()]
    .map((e) => ({ ...e, rate: e.games ? e.wins / e.games : 0 }))
    .sort((a, b) => b.wins - a.wins || b.rate - a.rate || a.games - b.games || a.id.localeCompare(b.id))
}

const label = (e) => (e.name && e.name.trim() ? e.name.trim().slice(0, 24) : `Joueur ${e.id.slice(-4)}`)

export const generalText = (rows, { global = false, limit = 10, prefix = '/' } = {}) => {
  const games = allGames()
  const head = `🏆 *CLASSEMENT GÉNÉRAL* — ${global ? 'depuis le début' : 'cette semaine'}`
  if (!rows.length) return `${head}\n\nPersonne n’a encore joué ${global ? '' : 'cette semaine '}dans ce groupe. Lance une partie : *${prefix}jeux* 🎮`
  const lines = rows.slice(0, limit).map((e, i) => {
    const detail = games
      .filter((g) => e.perGame[g.id]?.games)
      .map((g) => `${g.emoji} ${e.perGame[g.id].wins}`)
      .join(' • ')
    return `${MEDALS[i] || `${i + 1}.`} ${label(e)} — *${e.wins}* victoire${e.wins > 1 ? 's' : ''} / ${e.games} partie${e.games > 1 ? 's' : ''} (${Math.round(e.rate * 100)} %)${detail ? `\n    ${detail}` : ''}`
  })
  const foot = global ? `📅 Cette semaine : *${prefix}classement*` : `🌍 Depuis le début : *${prefix}classement global*`
  return `${head}\n\n${lines.join('\n')}\n\n${foot}\n📊 Détail d’un jeu : ${games.map((g) => `*${prefix}${g.words[0]} top*`).join(' • ')}`
}
