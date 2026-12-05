// Liste des jeux disponibles. Pour AJOUTER un jeu : créer src/games/<id>/index.js (voir docs/AJOUTER-UN-JEU.md) puis l’ajouter ici.
// Le réglage GAMES=loup,imposteur (.env) choisit ceux qui sont activés (tous par défaut).
export const GAME_LOADERS = {
  loup: () => import('./loup/index.js'),
  imposteur: () => import('./imposteur/index.js'),
}

export const enabledGameIds = (value = process.env.GAMES) => {
  const wanted = String(value || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return wanted.length ? wanted.filter((id) => id in GAME_LOADERS) : Object.keys(GAME_LOADERS)
}
