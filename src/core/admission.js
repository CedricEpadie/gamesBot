// Plafond de groupes (MAX_GROUPS) : un numéro WhatsApp utilisé par un bot supporte mal un nombre illimité de groupes.
// Les groupes servis sont mémorisés dans l’ordre d’arrivée ; au-delà du plafond, le bot ignore les autres.
// Un groupe que le bot a quitté libère sa place (voir syncPresent). Les groupes créés par le bot lui-même pour un jeu
// (groupe des loups, groupe des morts) ne comptent pas : voir registry.isAuxChat.
import { core } from '../config.js'
import { coreDb } from './db.js'

let served = null // Set des groupes servis
const warned = new Set() // groupes déjà prévenus que le bot est complet (une seule fois par lancement)

const load = () => {
  if (served) return served
  served = new Set(coreDb().prepare('SELECT group_jid AS g FROM admitted').all().map((r) => r.g))
  return served
}

const add = (jid) => {
  served.add(jid)
  coreDb().prepare('INSERT OR IGNORE INTO admitted (group_jid, at) VALUES (?, ?)').run(jid, Date.now())
}

export const maxGroups = () => core.antiban.maxGroups

// Vrai si ce groupe est (ou devient) servi. Faux = plafond atteint.
export const admit = (jid) => {
  if (!maxGroups()) return true
  const s = load()
  if (s.has(jid)) return true
  if (s.size >= maxGroups()) return false
  add(jid)
  return true
}

// Vrai la première fois qu'un groupe refusé est signalé (pour ne le prévenir qu'une fois)
export const firstRefusal = (jid) => {
  if (warned.has(jid)) return false
  warned.add(jid)
  return true
}

// Liste des groupes où le bot est présent : libère les places des groupes quittés, puis admet les nouveaux dans l'ordre.
export const syncPresent = (present) => {
  if (!maxGroups() || !present.length) return []
  const s = load()
  const here = new Set(present)
  for (const g of [...s]) {
    if (!here.has(g)) {
      s.delete(g)
      coreDb().prepare('DELETE FROM admitted WHERE group_jid = ?').run(g)
    }
  }
  const refused = []
  for (const g of present) if (!admit(g)) refused.push(g)
  return refused
}

export const servedCount = () => (maxGroups() ? load().size : null)
export const _resetAdmission = () => {
  served = null
  warned.clear()
}
