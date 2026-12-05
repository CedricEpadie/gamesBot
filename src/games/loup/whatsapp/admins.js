// 🛎️ Alertes aux administrateurs du bot (ADMIN_NUMBERS dans .env) : message privé + trace dans les logs
import { notifyAdmins as notify } from '../../../core/messenger.js'

// Une même alerte (même clé, par défaut le texte) au plus toutes les 5 minutes. Retourne true si au moins un administrateur a reçu le message.
export const notifyAdmins = (text, { key = text } = {}) => notify(text, { key })
