// Annonces envoyées à plusieurs groupes (nouveautés, fin de semaine, fin de saison, rappel du dimanche).
// `say` ne lève pas d'erreur : un envoi raté renvoie null. Une annonce n'est donc marquée « faite » que si elle est vraiment partie,
// sinon elle est retentée un peu plus tard, et un groupe en échec n'empêche jamais les suivants.
import { sleep, jitterMs } from '../core/utils.js'
import { isGroupAllowed } from '../core/allowed.js'
import { admit } from '../core/admission.js'

export const MAX_TRIES = 8 // au-delà, on arrête d'insister jusqu'au prochain redémarrage (bot retiré du groupe, par exemple)
export const RETRY_STEP_MS = 2 * 60_000 // après n échecs, nouvel essai au plus tôt dans n × 2 min (plafonné à 10 min)
const tries = new Map() // clé → { n, next }

export const resetTries = () => tries.clear()

// Lance send() pour un groupe ; vrai seulement si le message est parti (send() renvoie une valeur « vraie » ou lève une erreur sinon).
export const deliver = async (group, label, send) => {
  if (!isGroupAllowed(group) || !admit(group)) return false // groupe non autorisé ou au-delà du plafond MAX_GROUPS : aucune annonce
  const k = `${label}|${group}`
  const { n = 0, next = 0 } = tries.get(k) || {}
  if (n >= MAX_TRIES || Date.now() < next) return false
  let ok = false
  try {
    ok = Boolean(await send())
  } catch (e) {
    console.warn(`[imposteur] ${label} : erreur pour ${group} :`, e.message)
  }
  if (ok) tries.delete(k)
  else {
    tries.set(k, { n: n + 1, next: Date.now() + Math.min(n + 1, 5) * RETRY_STEP_MS })
    console.warn(`[imposteur] ${label} non envoyé à ${group} (essai ${n + 1}/${MAX_TRIES}), nouvel essai dans quelques minutes`)
  }
  return ok
}

// Petite pause entre deux groupes (pas de rafale d'envois)
export const betweenGroups = (pause) => (pause ? sleep(jitterMs(3, 8)) : undefined)
