// 🎉 Fêtes : décor des cartes (coins et couleur) et voix du présentateur (voir holidayVoice.js).
//
// Fêtes fixes (Noël, Nouvel An, Halloween, Saint-Valentin), mobiles (Pâques calculé) et religieuses du calendrier hégirien
// (Ramadan, Aïd el-Fitr, Tabaski : calculées avec le calendrier islamic-umalqura d’Intl, ±1 jour selon l’observation de la lune ;
// RAMADAN_START et TABASKI_DATE du .env les corrigent). Les fêtes nationales par défaut (11 févr., 20 mai) et vos propres fêtes
// (HOLIDAYS_CUSTOM) s’ajoutent. Pour une nouvelle fête fixe : une entrée dans FIXED ou dans HOLIDAYS_CUSTOM.
import { HOLIDAYS_CUSTOM, HOLIDAYS_ENABLED, HOLIDAYS_NATIONAL, RAMADAN_START, TABASKI_DATE } from './config.js'
import { hijriOf, localDate } from './periods.js'

const DAY = 86_400_000
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const md = (date) => date.slice(5)
const inMonthDay = (date, from, to) => (from <= to ? md(date) >= from && md(date) <= to : md(date) >= from || md(date) <= to) // « 12-27 → 01-03 » traverse le Nouvel An

// Dimanche de Pâques (calendrier grégorien) : algorithme de Meeus/Jones/Butcher
export const easterOf = (year) => {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Fêtes fixes : [début, fin] en « MM-JJ » (heure locale), inclus
const FIXED = [
  { id: 'noel', label: 'Noël', emojis: ['🎄', '🎁'], color: '#e0453a', range: ['12-18', '12-26'] },
  { id: 'nouvelan', label: 'Nouvel An', emojis: ['🎆', '🥂'], color: '#e6b422', range: ['12-27', '01-03'] },
  { id: 'halloween', label: 'Halloween', emojis: ['🎃', '🦇'], color: '#ff8a1f', range: ['10-24', '11-01'] },
  { id: 'valentin', label: 'Saint-Valentin', emojis: ['💘', '🌹'], color: '#ff5c8a', range: ['02-12', '02-14'] },
]

// Fêtes nationales par défaut (désactivables avec HOLIDAYS_NATIONAL=off) : « MM-JJ:Nom:emoji:jours »
const NATIONAL = '02-11:Fête de la Jeunesse:🎉:1;05-20:Fête nationale:🇨🇲:1'

// « MM-JJ:Nom:emoji:jours;… » → fêtes personnalisées (les entrées invalides sont ignorées)
export const parseCustom = (spec) =>
  String(spec || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((entry, i) => {
      const [date, label, emoji = '🎉', days = '1'] = entry.split(':').map((x) => x.trim())
      if (!/^\d{2}-\d{2}$/.test(date || '') || !label) return []
      const n = Math.max(1, Math.min(14, Math.floor(Number(days)) || 1))
      const end = addDays(`2024-${date}`, n - 1).slice(5) // 2024 : année bissextile, tous les MM-JJ existent
      return [{ id: `custom${i}`, label, emojis: [emoji, emoji], color: '#3ddc84', range: [date, end], generic: true }]
    })

const custom = () => [...(HOLIDAYS_NATIONAL ? parseCustom(NATIONAL) : []), ...parseCustom(HOLIDAYS_CUSTOM)]

// ───────── Fêtes du calendrier hégirien ─────────
// Hors correction du .env : Ramadan = mois 9, Aïd el-Fitr = 1ᵉʳ au 3 Chawwal, Tabaski = 10 au 12 Dhou al-hijja
const hijriMatch = (ts, month, d1, d2) => {
  const h = hijriOf(ts)
  return !!h && h.month === month && h.day >= d1 && h.day <= d2
}
const ramadanDays = () => 30

const MUSLIM = [
  {
    id: 'ramadan', label: 'Ramadan', emojis: ['🌙', '⭐'], color: '#d4af37',
    on: (date, ts) => (RAMADAN_START ? date >= RAMADAN_START && date <= addDays(RAMADAN_START, ramadanDays() - 1) : hijriMatch(ts, 9, 1, 30)),
  },
  {
    id: 'aid', label: 'Aïd el-Fitr', emojis: ['🌙', '🎉'], color: '#2fbf8f',
    on: (date, ts) => (RAMADAN_START ? date >= addDays(RAMADAN_START, ramadanDays()) && date <= addDays(RAMADAN_START, ramadanDays() + 2) : hijriMatch(ts, 10, 1, 3)),
  },
  {
    id: 'tabaski', label: 'Tabaski', emojis: ['🐑', '🌙'], color: '#3d9be0',
    on: (date, ts) => (TABASKI_DATE ? date >= TABASKI_DATE && date <= addDays(TABASKI_DATE, 2) : hijriMatch(ts, 12, 10, 12)),
  },
]

const PAQUES = { id: 'paques', label: 'Pâques', emojis: ['🐣', '🥚'], color: '#f2c94c' }

// Fête en cours à l’instant ts : { id, label, emojis: [e1, e2], color, generic? } ou null.
// options.enabled / options.custom permettent de tester sans dépendre du .env.
export const holidayAt = (ts = Date.now(), { enabled = HOLIDAYS_ENABLED, extra = custom() } = {}) => {
  if (!enabled) return null
  const date = localDate(ts)
  for (const h of MUSLIM) if (h.on(date, ts)) return h
  for (const h of FIXED) if (inMonthDay(date, h.range[0], h.range[1])) return h
  const year = Number(date.slice(0, 4))
  const easter = easterOf(year)
  if (date >= addDays(easter, -2) && date <= addDays(easter, 1)) return PAQUES // vendredi saint → lundi de Pâques
  for (const h of extra) if (inMonthDay(date, h.range[0], h.range[1])) return h
  return null
}

export const activeHoliday = (ts = Date.now()) => holidayAt(ts)

// Décor festif d’une carte de hauteur H : l’emoji de la fête dans les quatre coins du cadre. '' hors fête ou si les emojis ne sont pas chargés.
export const festiveDecor = (W, H, emojiImg, ts = Date.now(), options) => {
  const h = holidayAt(ts, options)
  if (!h) return ''
  const [a, b] = h.emojis
  const S = 44
  return emojiImg(a, 0, 0, S) + emojiImg(b, W - S, 0, S) + emojiImg(b, 0, H - S, S) + emojiImg(a, W - S, H - S, S)
}
