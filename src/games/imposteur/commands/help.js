// /aide : la liste des commandes du bot (texte). Les règles du jeu sont dans /regles.
import { config } from '../config.js'
import { say } from '../whatsapp/messenger.js'

const P = config.prefix

export const commandsText = () =>
  `🕵️ *L’IMPOSTEUR — les commandes*\n\n` +
  `🎮 *Jouer*\n` +
  `▫️ *${P}imposteur* : ouvre une partie • *${P}imposteur join* (ou *${P}imposteur join*) : la rejoindre • *${P}imposteur go* : la lancer\n` +
  `▫️ *${P}imposteur mot* (en privé au bot) : retrouver ton rôle si tu ne l’as pas reçu\n` +
  `▫️ *${P}imposteur etat* : où en est la partie • *${P}imposteur vote* : passer au vote (lanceur) • *${P}imposteur stop* : arrêter la partie\n` +
  `▫️ *${P}imposteur mode* / *format* : changer le mode ou le format • *${P}imposteur packs* : packs de mots (foot, musique, Yaoundé, Douala…)\n` +
  `▫️ *${P}imposteur revanche* : rejouer avec les mêmes joueurs\n\n` +
  `🏆 *Classements et stats*\n` +
  `▫️ *${P}imposteur top* : classement de la semaine (*${P}imposteur top global* : depuis le début) • *${P}imposteur top imposteur* / *${P}imposteur top civils* : meilleurs par camp\n` +
  `▫️ *${P}imposteur stats* : tes statistiques (*${P}imposteur stats global*) • *${P}imposteur defis* : défis de la semaine\n` +
  `▫️ *${P}imposteur saison* : classement de la saison (4 semaines) • *${P}imposteur records* : panthéon du groupe • *${P}imposteur versus @joueur* : duel entre deux joueurs\n▫️ *${P}imposteur groupe* : la carte d’identité du groupe • *${P}imposteur prestige* : repartir de zéro dès le niveau 20, avec une étoile\n\n` +
  `🔮 *Spectateurs*\n` +
  `▫️ *${P}imposteur pari @joueur* : devine l’imposteur sans jouer • *${P}imposteur pari civils* / *${P}imposteur pari imposteur* : mise sur le camp gagnant • *${P}imposteur voyants* : classement des voyants (série « Œil de lynx »)\n\n` +
  `📖 *${P}imposteur regles* : la carte des règles du jeu • *${P}imposteur aide top* (ou autre commande) : le détail d’une commande\n` +
  `🔧 Admin : *${P}imposteur ajouter* (mots) • *${P}imposteur reset* (effacer les scores)`

// Détail court par commande : « /aide top ». Clés = nom de la commande ; ALIASES renvoie les autres noms vers la bonne fiche.
export const DETAILS = {
  imposteur: () =>
    `🎮 *${P}imposteur* : ouvre une partie dans le groupe.\n▫️ *${P}imposteur join* (ou *${P}imposteur join*) : rejoindre • *${P}imposteur go* : lancer (3 à 15 joueurs)\n▫️ *${P}imposteur mot* (en privé) : retrouver ton rôle • *${P}imposteur etat* : où en est la partie\n▫️ *${P}imposteur vote* : passer au vote (lanceur) • *${P}imposteur stop* : arrêter la partie\n📖 Les règles : *${P}imposteur regles*`,
  revanche: () => `🔁 *${P}imposteur revanche* : relance tout de suite une partie avec les mêmes joueurs que la dernière (nouveau mot, autres imposteurs). Réservé aux joueurs de la partie qui vient de finir.`,
  top: () =>
    `🏆 *${P}imposteur top* : classement de la semaine (il repart de zéro chaque lundi).\n▫️ *${P}imposteur top global* : depuis le début\n▫️ *${P}imposteur top imposteur* : les meilleurs imposteurs (taux de victoire, au moins 3 parties)\n▫️ *${P}imposteur top civils* : les meilleurs détectives (au moins 5 parties)\nPersonne n’est mentionné.`,
  stats: () =>
    `📈 *${P}imposteur stats* : ta carte de profil de la semaine. *${P}imposteur stats global* : depuis le début. *${P}imposteur stats @joueur* : celle d’un autre.\nElle montre ton niveau, ton style de jeu, tes séries, ton pack de prédilection, ta bête noire, ton chasseur et ta victime, tes titres et tes défis.`,
  defis: () => `🎯 *${P}imposteur defis* : les 3 défis de la semaine (facile, moyen, difficile), les mêmes pour tout le groupe, avec ta progression.`,
  saison: () => `🏁 *${P}imposteur saison* : classement de la saison (4 semaines). Il repart de zéro à chaque saison, le champion reçoit une couronne. Tes stats à vie ne changent pas.`,
  records: () => `🏛️ *${P}imposteur records* : le panthéon du groupe, c’est-à-dire les records à vie (série, score, bluff, flair, MVP…) et qui les détient.`,
  versus: () => `⚔️ *${P}imposteur versus @joueur* : te compare à lui ; *${P}imposteur versus @a @b* compare deux joueurs. Ajoute *semaine* pour la semaine.\nLa carte montre les chiffres, les styles, les votes de l’un contre l’autre, les parties face à face ou dans la même équipe, et le pack où l’écart est le plus grand.`,
  groupe: () => `🪪 *${P}imposteur groupe* : la carte d’identité du groupe : parties jouées, victoires de l’imposteur, jour et heure favoris, pack favori, style dominant, tendance du mois et hall des prestiges.`,
  prestige: () => `⭐ *${P}imposteur prestige* : dès le niveau 20, repars au niveau 1 avec une étoile à côté de ton nom. *${P}imposteur prestige oui* confirme. Tes victoires, records et titres restent.`,
  pari: () => `🔮 *${P}imposteur pari* : pour les spectateurs, pendant une partie.\n▫️ *${P}imposteur pari @joueur* : devine qui est l’imposteur\n▫️ *${P}imposteur pari civils* ou *${P}imposteur pari imposteur* : mise sur le camp gagnant\nLes bonnes devinettes alimentent *${P}imposteur voyants*.`,
  voyants: () => `🔮 *${P}imposteur voyants* : le classement des spectateurs qui devinent le mieux, avec la série « Œil de lynx » (3, 5 puis 10 bonnes devinettes d’affilée).`,
  regles: () => `📜 *${P}imposteur regles* : la carte des règles du jeu.`,
  aide: () => `📜 *${P}imposteur aide* : la liste des commandes. *${P}imposteur aide top* (ou toute autre commande) : le détail de celle-ci.`,
}
const ALIASES = {
  join: 'imposteur', go: 'imposteur', vote: 'imposteur', stop: 'imposteur', mot: 'imposteur', etat: 'imposteur', état: 'imposteur', jouer: 'imposteur',
  rejouer: 'revanche', rematch: 'revanche', classement: 'top', stat: 'stats', profil: 'stats', defi: 'defis', défis: 'defis', défi: 'defis', saisons: 'saison', season: 'saison',
  record: 'records', pantheon: 'records', panthéon: 'records', vs: 'versus', duel: 'versus', comparer: 'versus', group: 'groupe', identite: 'groupe', identité: 'groupe',
  voyant: 'voyants', parier: 'pari', règles: 'regles', regle: 'regles', help: 'aide', commandes: 'aide',
}
export const detailOf = (word) => {
  const w = String(word || '').toLowerCase().replace(new RegExp(`^${P.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '')
  const fn = DETAILS[w] || DETAILS[ALIASES[w]]
  return fn ? fn() : null
}

export default {
  name: 'aide',
  aliases: ['help', 'commandes'],
  async run({ chat, rest }) {
    if (!rest?.length) return say(chat, commandsText())
    const d = detailOf(rest[0])
    await say(chat, d || `❓ Je ne connais pas la commande « ${String(rest[0]).slice(0, 20)} ». *${P}imposteur aide* donne la liste.`)
  },
}
