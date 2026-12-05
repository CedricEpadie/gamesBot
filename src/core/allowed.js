// Liste blanche optionnelle des groupes (ALLOWED_GROUPS dans .env, identifiants séparés par des virgules).
// Vide (par défaut) : tous les groupes sont acceptés. Sinon, le bot ignore les autres groupes et ne leur envoie aucune annonce :
// utile pour qu'un inconnu ne puisse pas ajouter le bot dans n'importe quel groupe.
import { core } from '../config.js'

export const isGroupAllowed = (jid) => !core.allowedGroups.length || core.allowedGroups.includes(jid)
