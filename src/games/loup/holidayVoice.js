// 🎙️ Voix de fête : phrases du présentateur propres à chaque fête, utilisées à la place des phrases habituelles (voir narrator.js).
// Chaque phrase garde le titre habituel de l’événement (« LOUP-GAROU », « LE VILLAGE GAGNE ! »…) pour que la partie reste lisible.
// Événements concernés : lobbyIntro (ouverture de la salle), nightFalls, dawn, winVillage, winWolves.
import { bagDraw, chance } from './random.js'
import { holidayAt } from './holidays.js'

export const VOICE = {
  noel: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Noël* 🎄\n\nJoyeux Noël ! Sous la neige, le village s’endort… et les loups ont déjà repéré les cadeaux.', '🐺 *LOUP-GAROU — spécial Noël* 🎄\n\nLes guirlandes brillent, la bûche refroidit… une nouvelle partie commence !'],
    nightFalls: ['Les guirlandes s’éteignent une à une, le village s’endort sous les étoiles de Noël… 🎄😴', 'Le Père Noël est passé, le village ferme les yeux… (mais les loups, eux, veillent) 🎁😴'],
    dawn: ['Le matin de Noël se lève sur le village : qu’a laissé la nuit au pied du sapin ? 🎄🐓', 'Les cloches de Noël sonnent : le village se réveille… 🔔'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nQuel beau cadeau de Noël : la meute est vaincue ! 🎄🏡', '🎉 *LE VILLAGE GAGNE !*\nLes loups repartent bredouilles, la fête peut continuer ! 🎁'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nPas de cadeaux pour le village cette année… 🎄🌕', '🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont mangé la dinde, et le reste du village avec. 🌕'],
  },
  nouvelan: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Nouvel An* 🎆\n\nBonne année ! Le village trinque… pendant que les loups font leurs bonnes résolutions.'],
    nightFalls: ['Les feux d’artifice s’éteignent, le village s’endort pour sa première nuit de l’année… 🎆😴'],
    dawn: ['Le premier matin de l’année se lève sur le village… 🥂🐓'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nL’année commence bien : la meute est vaincue ! 🎆🏡'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nBonne résolution des loups : dévorer tout le village. 🎆🌕'],
  },
  halloween: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Halloween* 🎃\n\nLes citrouilles grimacent, les chauves-souris tournent… quelle nuit pour une partie !', '🐺 *LOUP-GAROU — spécial Halloween* 🎃\n\nBonbons ou sortilège ? Ce soir, les loups choisissent le sortilège…'],
    nightFalls: ['Les citrouilles s’allument, les chauves-souris s’envolent : la nuit d’Halloween tombe… 🎃😴', 'Un rire sinistre résonne dans les ruelles : le village s’endort… 🦇😴'],
    dawn: ['Les citrouilles s’éteignent, le matin chasse les fantômes… 🎃🐓', 'L’aube se lève sur un village qui a eu très peur… 🦇🌅'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nLes loups sont démasqués : fin de la frousse, place aux bonbons ! 🎃🏡', '🎉 *LE VILLAGE GAGNE !*\nHalloween sauvé : la meute n’aura pas les friandises ! 🎃'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nLe village a eu le sortilège… 🎃🌕', '🐺 *LES LOUPS-GAROUS GAGNENT !*\nJoyeux Halloween : les vrais monstres étaient parmi vous. 🦇🌕'],
  },
  paques: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Pâques* 🐣\n\nJoyeuses Pâques ! Les cloches sont passées… et les loups cherchent les œufs.', '🐺 *LOUP-GAROU — spécial Pâques* 🐣\n\nLe printemps s’éveille, la chasse aux œufs commence — et celle aux loups aussi !'],
    nightFalls: ['Les cloches se taisent, le village s’endort au milieu des œufs cachés… 🥚😴'],
    dawn: ['Le matin de Pâques se lève : les œufs brillent dans l’herbe… 🐣🐓'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nLa chasse aux loups est un succès : à vous le chocolat ! 🐣🏡'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont tout trouvé : œufs… et villageois. 🥚🌕'],
  },
  ramadan: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Ramadan* 🌙\n\nRamadan Mubarak ! Entre deux ftours, une partie s’ouvre : le village s’endort, les loups rôdent.', '🐺 *LOUP-GAROU — spécial Ramadan* 🌙\n\nRamadan Kareem ! Le croissant brille sur le village : qui sera démasqué ce soir ?'],
    nightFalls: ['Le croissant brille au-dessus des toits, le village s’endort paisiblement… 🌙😴', 'Après les prières et les veillées, le village ferme les yeux… 🌙😴'],
    dawn: ['Le jour se lève sur le village, l’heure du s’hour est passée… 🌅🐓', 'Les premières lueurs de l’aube : le village se réveille… 🌙🌅'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nQue cette victoire soit douce comme un ftour partagé ! 🌙🏡', '🎉 *LE VILLAGE GAGNE !*\nLa meute est vaincue : Ramadan Mubarak à tout le village ! 🌙'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nMême le mois béni n’a pas suffi à les arrêter… 🌙🌕', '🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont rompu le jeûne… avec tout le village. 🌙🌕'],
  },
  aid: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Aïd* 🌙\n\nAïd Moubarak ! Le village est en fête… et les loups aussi, à leur façon.'],
    nightFalls: ['La fête s’apaise, le village s’endort, le cœur léger… 🌙😴'],
    dawn: ['Le matin de fête se lève, les voisins se saluent… 🎉🐓'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nAïd Moubarak : la meute est vaincue, la fête continue ! 🌙🏡'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont gâché la fête… 🌙🌕'],
  },
  tabaski: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Tabaski* 🐑\n\nBonne Tabaski ! Les moutons sont à l’abri… les villageois, beaucoup moins.'],
    nightFalls: ['Les moutons bêlent, puis se taisent : le village s’endort… 🐑😴'],
    dawn: ['Le matin de la Tabaski se lève sur le village en fête… 🐑🐓'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nBonne Tabaski : les loups n’auront pas le mouton ! 🐑🏡'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont tout mangé, même le mouton de la fête. 🐑🌕'],
  },
  valentin: {
    lobbyIntro: ['🐺 *LOUP-GAROU — spécial Saint-Valentin* 💘\n\nL’amour est dans l’air… et les crocs aussi.'],
    nightFalls: ['Les cœurs battent, les volets se ferment : le village s’endort… 💘😴'],
    dawn: ['Un matin de roses et de soupçons se lève sur le village… 🌹🐓'],
    winVillage: ['🎉 *LE VILLAGE GAGNE !*\nL’amour triomphe de la meute ! 💘🏡'],
    winWolves: ['🐺 *LES LOUPS-GAROUS GAGNENT !*\nLes loups ont brisé bien des cœurs… 💘🌕'],
  },
}

// Fêtes sans voix propre (nationales, personnalisées) : phrases génériques avec le nom de la fête
const generic = (label, emoji) => ({
  lobbyIntro: [`🐺 *LOUP-GAROU — ${label}* ${emoji}\n\nBonne ${label} à tous ! Le village fête… puis s’endort, et les loups rôdent.`],
  nightFalls: [`Le village s’endort après la fête (${label}) ${emoji}😴`],
  dawn: [`Le matin de la fête (${label}) se lève sur le village ${emoji}🐓`],
  winVillage: [`🎉 *LE VILLAGE GAGNE !*\nBonne ${label} : la meute est vaincue ! ${emoji}🏡`],
  winWolves: [`🐺 *LES LOUPS-GAROUS GAGNENT !*\nLa fête (${label}) tourne mal pour le village… ${emoji}🌕`],
})

export const voiceOf = (holiday) => (holiday ? VOICE[holiday.id] || (holiday.generic ? generic(holiday.label, holiday.emojis[0]) : null) : null)

// Phrase de fête pour l’événement `key`, ou null (hors fête, événement non concerné, ou tirage « phrase habituelle »).
// p = proportion de phrases festives pendant une fête ; rnd et holiday sont injectables pour les tests.
export const festiveLine = (key, { holiday = holidayAt(), p = 0.6, rnd = chance } = {}) => {
  const phrases = voiceOf(holiday)?.[key]
  if (!phrases?.length || !rnd(p)) return null
  return bagDraw(`festive:${holiday.id}:${key}`, phrases)
}
