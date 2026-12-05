// Nouveautés annoncées aux groupes après une mise à jour (une fois par groupe). Les plus récentes en premier.
// À chaque version qui change le jeu : ajouter une entrée en tête (3 ou 4 lignes courtes, côté joueurs).
export const CHANGELOG = [
  {
    version: '2.5.0',
    items: ['🎲 Thèmes bien plus variés : chaque pack (Base, Foot, Jeux vidéo, Musique, Anime, Douala, Yaoundé…) a la même chance de sortir, et jamais le même pack deux parties de suite.'],
  },
  {
    version: '2.4.1',
    items: ['🔔 Les annonces du bot (nouveautés, fin de semaine, fin de saison) sont maintenant renvoyées jusqu’à ce que le groupe les reçoive vraiment.'],
  },
  {
    version: '2.4.0',
    items: ['📚 Beaucoup plus de mots : environ 330 nouvelles paires dans chaque catégorie de tous les packs (627 au total).'],
  },
  {
    version: '2.3.1',
    items: ['⏱️ Plus de temps pour souffler : le débat dure 90 s (au lieu de 60) et le vote 60 s (au lieu de 45).'],
  },
  {
    version: '2.3.0',
    items: [
      '😤 /stats révèle ta bête noire (qui t’accuse le plus), ton chasseur (qui te démasque) et ta victime (que tu démasques).',
      '📜 /aide top, /aide stats… : le détail de chaque commande en quelques lignes.',
    ],
  },
  {
    version: '2.2.0',
    items: [
      '🥷 /top imposteur et /top civils : les meilleurs imposteurs et les meilleurs détectives du groupe.',
      '⚔️ /versus montre aussi le pack où l’écart entre les deux joueurs est le plus grand.',
      '🪪 /groupe affiche la tendance du mois et le hall des prestiges.',
      '👋 Un petit mot de bienvenue quand quelqu’un revient après plus de deux semaines.',
    ],
  },
  {
    version: '2.1.0',
    items: [
      '⭐ Prestige : au niveau 20, /prestige te ramène au niveau 1 avec une étoile à côté de ton nom.',
      '🎯 /stats montre ton pack de prédilection (« Spécialiste Foot : 71 % ») et celui où tu galères.',
      '🪪 /groupe : la carte d’identité du groupe (parties, imposteur, jour et heure favoris, pack, style).',
      '🔕 /top et /saison ne taguent plus personne.',
    ],
  },
  {
    version: '2.0.0',
    items: [
      '🏁 Saisons de 4 semaines : /saison, un champion de saison et un classement qui repart de zéro (tes stats restent).',
      '🆙 Niveaux et XP : chaque partie te fait progresser, même sans gagner. Ton niveau est sur /stats.',
      '⏸️ Mises à jour et coupures sans douleur : la partie reprend avec le temps restant de chacun.',
      '📊 Le lundi : un seul résumé illustré (MVP, voyant, rivalité, record battu).',
    ],
  },
  {
    version: '1.15.0',
    items: [
      '⭐ Moment fort : en fin de partie, le bot relève le fait marquant (unanimité à tort, imposteur invisible, vote à une voix, victoire volée sur le mot).',
      '🔮 Spectateurs : /pari civils ou /pari imposteur pour miser sur le camp gagnant. 3, 5 ou 10 bonnes devinettes d’affilée = titre Œil de lynx.',
      '⚔️ /versus compare aussi les styles de jeu. ⏳ À 20 s de ton tour, un message privé discret te prévient.',
    ],
  },
  {
    version: '1.14.1',
    items: ['📜 /aide affiche maintenant la liste des commandes, et /regles la carte des règles du jeu.'],
  },
  {
    version: '1.14.0',
    items: [
      '🔮 Spectateurs : /pari @joueur pour deviner l’imposteur sans jouer. /voyants : le classement de ceux qui voient juste.',
      '🎭 Le bot annonce quand un joueur change de style (« Le Bavard » devient « Le Silencieux »), chiffres à l’appui.',
      '🛟 Si les images tombent en panne, le bot passe tout seul en cartes texte : la partie continue.',
    ],
  },
  {
    version: '1.13.0',
    items: [
      '⚔️ /versus @joueur : carte de duel entre deux joueurs. Rivalités et duos complices mis en scène.',
      '🔁 /revanche : mêmes joueurs, nouveau mot, autre imposteur. Rappel du dimanche à 18 h : MVP provisoire et défis presque réussis.',
    ],
  },
  {
    version: '1.12.0',
    items: [
      '🏛️ /records : le panthéon du groupe (plus longue série, plus gros score, plus grand bluff).',
      '🎉 Le présentateur a des phrases de fête (Ramadan, Noël, Pâques…). Nouvelles catégories : anime et jeux vidéo. Mots mieux équilibrés.',
    ],
  },
  {
    version: '1.11.0',
    items: ['🏷️ Surnoms de joueur plus fins (24 styles) d’après ta façon de jouer : tape /stats pour voir le tien.'],
  },
]

const parts = (v) => String(v).split('.').map((n) => Number(n) || 0)
export const compareVersions = (a, b) => {
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}
