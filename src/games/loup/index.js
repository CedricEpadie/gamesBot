// 🐺 Jeu « Loup-Garou » : descripteur branché sur le noyau (voir src/core/registry.js pour le contrat d’un jeu).
import { ROLE_DELIVERY, INFO_DELIVERY, RENDER_RECOVER_SECONDS } from './config.js'
import { ROLES, ROLE_ORDER } from './game/roles.js'
import { loadNameAssets, loadEmoji } from './cards/assets.js'
import { bigCard, listCard } from './cards/render.js'
import { rulesCard, rolesCard, compositionCard } from './cards/infoCards.js'
import { setRenderAlert } from './cards/renderGate.js'
import { notifyAdmins } from './whatsapp/admins.js'
import { games } from './state.js'
import { wolfGroups, cleanupOrphans } from './game/wolfGroup.js'
import { resumeGames } from './game/resume.js'
import { startWeekly } from './weekly.js'
import { onMessage } from './handlers/messages.js'
import { COMMAND_WORDS } from './config.js'
import { topOf, weeklyTop } from './persistence/stats.js'
import { weekWindow } from './periods.js'
import { num } from '../../core/utils.js'

export default {
  id: 'loup',
  label: 'Loup-Garou',
  emoji: '🐺',
  words: [...COMMAND_WORDS],

  hasGame: (chat) => games.has(chat),
  // Groupes créés par le jeu (groupe des loups, groupe des morts) : ni liste blanche, ni plafond de groupes
  ownsChat: (chat) => wolfGroups.has(chat),
  gamesCount: () => games.size,
  onMessage,

  help: () => 'village contre loups-garous, nuits et jours, rôles spéciaux (6 à 20 joueurs)',

  // Démarrage unique : moteur d’images et vérification des cartes
  async start() {
    // Moteur d’images en difficulté : le bot passe seul en cartes texte et prévient les admins (ADMIN_NUMBERS) ; retour auto à l’image
    setRenderAlert((ev) =>
      ev.degraded
        ? notifyAdmins(`⚠️ *Loup-Garou* : le moteur d’images est en difficulté (${ev.reason}).\nLe bot envoie ses cartes en *texte* en attendant. Nouvel essai d’image dans ${RENDER_RECOVER_SECONDS} s.`, { key: 'render-down' })
        : notifyAdmins(`✅ *Loup-Garou* : le moteur d’images est rétabli (panne de ${Math.round(ev.downMs / 1000)} s). Les cartes en image sont de retour.`, { key: 'render-up' })
    )

    loadNameAssets()
    try {
      loadEmoji() // aussi nécessaire aux cartes d’information (règles, rôles, composition)
    } catch (e) {
      console.warn('[loup-garou] emojis des rôles indisponibles :', e.message)
    }

    // Vérifie au démarrage que les cartes peuvent être générées (emojis, polices, sharp)
    if (ROLE_DELIVERY === 'photo') {
      try {
        for (const r of ROLE_ORDER) await bigCard({ role: r, title: ROLES[r].label, subtitle: ROLES[r].camp, lines: ROLES[r].lines })
        await listCard({ role: 'garde', title: 'TEST', subtitle: 'test', items: [{ name: 'Test', num: '0000' }], notes: ['ok'] })
      } catch (e) {
        console.error(
          `❌ Impossible de générer les cartes du Loup-Garou (${e.message}).\n` +
            `   Vérifie que les dépendances (sharp) sont installées et que les dossiers assets/ et fonts/ sont présents,\n` +
            `   ou mets LOUP_ROLE_DELIVERY=text dans .env (cartes en texte, sans image).`
        )
        process.exit(1)
      }
    }

    // Les cartes d’information publiques ne bloquent pas le démarrage : en cas de problème, le bot enverra du texte
    if (INFO_DELIVERY === 'photo') {
      try {
        await Promise.all([rulesCard(), rolesCard(), compositionCard({ highlight: 6 })])
      } catch (e) {
        console.warn(`[loup-garou] cartes d’information impossibles (${e.message}) : les règles et rôles seront envoyés en texte.`)
      }
    }
  },

  // À chaque connexion : tâches hebdomadaires, reprise des parties sauvegardées, puis dissolution des groupes de loups orphelins
  onConnected() {
    startWeekly() // annonce du MVP de la semaine (rattrape une annonce manquée pendant une coupure)
    return resumeGames()
      .catch((e) => console.warn('[loup-garou] reprise des parties :', e.message))
      .then(() => cleanupOrphans())
      .catch((e) => console.warn('[loup-garou] nettoyage des groupes :', e.message))
  },

  // Les parties sont sauvegardées à chaque début de nuit et de jour : rien à faire à l’arrêt
  async shutdown() {},

  // Classement du groupe pour le classement général
  standings: (chat, { global = false } = {}) =>
    (global ? topOf(chat, 1000, { includeZero: true }) : weeklyTop(chat, weekWindow(), 1000)).map((r) => ({ id: num(r.jid), name: r.name, games: r.played, wins: r.wins })),
}
