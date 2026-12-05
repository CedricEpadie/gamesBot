// Compatibilité de styles dans /versus : une ligne drôle à partir des surnoms et des chiffres déjà calculés par le moteur de styles.
import { styleOf } from './style.js'
import { pick } from '../core/utils.js'

const DIFF = [
  (x, y) => `🎭 *${x}* contre *${y}* : le choc des méthodes !`,
  (x, y) => `🎭 *${x}* face à *${y}* : deux écoles, un seul vainqueur.`,
  (x, y) => `🎭 *${x}* et *${y}* : on n’a pas fini de les opposer.`,
]
const SAME = [
  (x) => `🎭 Deux *${x}* face à face : le duel des jumeaux !`,
  (x) => `🎭 Même style pour tous les deux (*${x}*) : ça va se jouer à rien.`,
]

// a et b : stats avec pairs (withPeers). Retourne le texte (avec les chiffres), ou null si l'un des deux est encore Novice.
export const styleClash = (a, b) => {
  const sa = styleOf(a)
  const sb = styleOf(b)
  if (sa.novice || sb.novice || !sa.nickname || !sb.nickname) return null
  if (sa.nickname === sb.nickname) return `${pick(SAME)(sa.nickname)}\n   ↳ ${sa.why} / ${sb.why}`
  return `${pick(DIFF)(sa.nickname, sb.nickname)}\n   ↳ ${sa.nickname} : ${sa.why}\n   ↳ ${sb.nickname} : ${sb.why}`
}
