// Configuration du noyau commun (connexion WhatsApp, anti-bannissement, administration).
// Les réglages propres à chaque jeu sont dans src/games/<jeu>/config.js.
import path from 'node:path'
import './env.js'
import { ROOT } from './paths.js'

const env = process.env
const digits = (s) => String(s || '').replace(/\D/g, '')
const bool = (v, def) => (v === undefined || v === '' ? def : !['0', 'false', 'non', 'no', 'off'].includes(String(v).toLowerCase()))
const int = (v, def, min = 0) => {
  if (v === undefined || v === '') return def
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.max(min, n) : def
}

export const core = {
  // Préfixe des commandes
  prefix: env.PREFIX || '/',
  // Dossier de session WhatsApp : à placer sur un volume persistant
  authDir: env.AUTH_DIR || path.join(ROOT, 'auth'),
  // ex. 237600000000 → connexion par code de jumelage au lieu du QR
  pairingNumber: digits(env.PAIRING_NUMBER),
  // Données persistantes (bases SQLite, sauvegardes, battement de cœur) : à placer sur un volume persistant
  dataDir: env.DATA_DIR || path.join(ROOT, 'data'),
  // Fuseau horaire des semaines, saisons et annonces
  timezone: env.TIMEZONE || 'Africa/Douala',

  // Numéros autorisés à utiliser les commandes admin et qui reçoivent les alertes en privé (le compte du bot est toujours admin)
  admins: String(env.ADMIN_NUMBERS || '').split(/[,;\n]+/).map(digits).filter(Boolean),

  // Groupes autorisés (identifiants @g.us séparés par des virgules ; vide = tous)
  allowedGroups: String(env.ALLOWED_GROUPS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (s.includes('@') ? s : `${s}@g.us`)),

  // Une seule partie à la fois par groupe (tous jeux confondus) : évite deux jeux qui se disputent les messages d’un groupe
  oneGamePerGroup: bool(env.ONE_GAME_PER_GROUP, true),

  // Prudence anti-bannissement (voir docs/ANTIBAN.md)
  antiban: {
    // écart aléatoire entre deux envois (tous groupes confondus), puis entre deux envois vers un même chat
    gapMinMs: int(env.SEND_GAP_MIN_MS, 300),
    gapMaxMs: int(env.SEND_GAP_MAX_MS, 700),
    chatGapMs: int(env.SEND_CHAT_GAP_MS, 1000),
    // nombre maximal de groupes servis par ce numéro (0 = illimité)
    maxGroups: int(env.MAX_GROUPS, 5),
  },

  // Opérations « structurelles » sur les groupes (créer un groupe, ajouter / retirer des membres, liens d’invitation, quitter) :
  // ce sont les gestes les plus surveillés par WhatsApp. Limites strictes, valables pour tout le bot (0 = pas de limite).
  groupOps: {
    maxSecretGames: int(env.MAX_SECRET_GAMES, 2), // parties simultanées autorisées à créer des groupes secrets (0 = aucune)
    createPerDay: int(env.GROUP_CREATE_PER_DAY, 12), // groupes créés par 24 h
    opsPerHour: int(env.GROUP_OPS_PER_HOUR, 180), // créations + ajouts + retraits + liens + sorties par heure
    gapMinMs: int(env.GROUP_OP_GAP_MIN_MS, 2500), // écart aléatoire minimal entre deux opérations de ce type
    gapMaxMs: int(env.GROUP_OP_GAP_MAX_MS, 5000),
  },

  // Mémoire des groupes servis et métadonnées (secondes)
  groupCacheTtlMs: int(env.GROUP_CACHE_TTL_S, 1800) * 1000,
}
