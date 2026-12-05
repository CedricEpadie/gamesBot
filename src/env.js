// Chargement du fichier .env (à importer AVANT toute lecture de process.env) et réglages « par jeu ».
//
// Un réglage commun s’écrit normalement (ROLE_DELIVERY=photo). Pour qu’il ne vaille que pour UN jeu, préfixe-le :
//   LOUP_ROLE_SELF_DESTRUCT=45      → seulement le Loup-Garou
//   IMPOSTEUR_ROLE_SELF_DESTRUCT=90 → seulement l’Imposteur
// Le réglage préfixé gagne ; sinon le réglage commun s’applique ; sinon la valeur par défaut du jeu.
import path from 'node:path'
import { ROOT } from './paths.js'

// SKIP_ENV_FILE=1 (tests) : n’utilise pas le .env de la machine, pour des tests identiques partout
if (process.env.SKIP_ENV_FILE !== '1') {
  try {
    process.loadEnvFile(path.join(ROOT, '.env')) // Node ≥ 20.12 ; sans .env, on utilise les variables d’environnement de l’hébergeur
  } catch {}
}

export const scopedEnv = (scope) =>
  new Proxy(process.env, {
    get(target, key) {
      if (typeof key !== 'string') return target[key]
      const own = target[`${scope}_${key}`]
      return own !== undefined && own !== '' ? own : target[key]
    },
  })
