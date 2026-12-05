import './setup.js'
import test from 'node:test'
import assert from 'node:assert/strict'

const H = await import('../../src/games/loup/holidays.js')
const V = await import('../../src/games/loup/holidayVoice.js')
const { narratorKeys, phrasesOf, tell } = await import('../../src/games/loup/game/narrator.js')
const { svgPage, emojiImg } = await import('../../src/games/loup/cards/kit.js')

// Midi à Douala (UTC+1) = 11:00 UTC ; `at('2026-12-25')` = ce jour-là, heure locale
const at = (date) => Date.parse(`${date}T11:00:00Z`)
const on = { enabled: true, extra: H.parseCustom('02-11:Fête de la Jeunesse:🎉:1;05-20:Fête nationale:🇨🇲:1') }
const id = (date, opts = on) => H.holidayAt(at(date), opts)?.id ?? null

test('Pâques : dimanche de Pâques calculé (années connues)', () => {
  assert.equal(H.easterOf(2024), '2024-03-31')
  assert.equal(H.easterOf(2025), '2025-04-20')
  assert.equal(H.easterOf(2026), '2026-04-05')
  assert.equal(H.easterOf(2027), '2027-03-28')
})

test('fêtes fixes : bornes incluses, Nouvel An à cheval sur deux années, rien hors fête', () => {
  assert.equal(id('2026-12-17'), null)
  assert.equal(id('2026-12-18'), 'noel')
  assert.equal(id('2026-12-26'), 'noel')
  assert.equal(id('2026-12-27'), 'nouvelan')
  assert.equal(id('2027-01-01'), 'nouvelan')
  assert.equal(id('2027-01-03'), 'nouvelan')
  assert.equal(id('2027-01-04'), null)
  assert.equal(id('2026-10-23'), null)
  assert.equal(id('2026-10-24'), 'halloween')
  assert.equal(id('2026-11-01'), 'halloween')
  assert.equal(id('2026-11-02'), null)
  assert.equal(id('2025-02-13'), 'valentin') // (en 2027, le 13 février tombe pendant le Ramadan, qui a priorité)
  assert.equal(id('2026-08-10'), null)
})

test('Pâques : du vendredi saint au lundi de Pâques', () => {
  assert.equal(id('2026-04-02'), null)
  assert.equal(id('2026-04-03'), 'paques') // vendredi saint
  assert.equal(id('2026-04-05'), 'paques')
  assert.equal(id('2026-04-06'), 'paques') // lundi de Pâques
  assert.equal(id('2026-04-07'), null)
})

test('Ramadan, Aïd el-Fitr et Tabaski : calendrier hégirien calculé', () => {
  // 1ᵉʳ Ramadan 1447 (umm al-qura) = 18 février 2026 ; 30 Ramadan = 19 mars ; 1ᵉʳ Chawwal = 20 mars ; 10 Dhou al-hijja = 27 mai
  assert.equal(id('2026-02-17'), null)
  assert.equal(id('2026-02-18'), 'ramadan')
  assert.equal(id('2026-03-10'), 'ramadan')
  assert.equal(id('2026-03-19'), 'ramadan')
  assert.equal(id('2026-03-20'), 'aid')
  assert.equal(id('2026-03-22'), 'aid')
  assert.equal(id('2026-03-23'), null)
  assert.equal(id('2026-05-26'), null)
  assert.equal(id('2026-05-27'), 'tabaski')
  assert.equal(id('2026-05-29'), 'tabaski')
  assert.equal(id('2027-02-08'), 'ramadan', 'Ramadan 2027')
})

test('fêtes nationales par défaut et fêtes personnalisées', () => {
  assert.equal(id('2025-02-11'), 'custom0')
  assert.equal(H.holidayAt(at('2027-05-20'), on).label, 'Fête nationale')
  assert.equal(id('2027-05-21'), null)
  assert.equal(id('2027-05-20', { enabled: true, extra: [] }), null, 'HOLIDAYS_NATIONAL=off')
  const mine = H.parseCustom('10-01:Réunification:🎉:2; 08-15:Assomption:🙏; ; xx-yy:Faux:🎉; 12-31')
  assert.deepEqual(mine.map((h) => [h.label, h.range]), [['Réunification', ['10-01', '10-02']], ['Assomption', ['08-15', '08-15']]], 'entrées invalides ignorées')
  assert.equal(H.holidayAt(at('2026-10-02'), { enabled: true, extra: mine }).label, 'Réunification')
  assert.equal(H.parseCustom('12-30:Longue:🎉:5')[0].range[1], '01-03', 'une fête de plusieurs jours peut passer le Nouvel An')
})

test('priorité et interrupteur', () => {
  assert.equal(id('2026-12-25', { enabled: false, extra: [] }), null, 'HOLIDAYS=off')
  assert.equal(H.holidayAt(at('2026-12-25'), { enabled: true, extra: H.parseCustom('12-25:Perso:🎉') }).id, 'noel', 'une fête intégrée passe avant une fête personnalisée')
})

test('la date locale décide : 23 h 30 UTC le 31 déc. est déjà le 1ᵉʳ janvier à Douala', () => {
  assert.equal(H.holidayAt(Date.parse('2026-12-31T23:30:00Z'), on).id, 'nouvelan')
  assert.equal(H.holidayAt(Date.parse('2026-12-26T23:30:00Z'), on).id, 'nouvelan', '26 déc. 23 h 30 UTC = 27 déc. 00 h 30 local')
})

test('voix de fête : chaque fête a ses phrases et garde les titres habituels', () => {
  for (const [holiday, voice] of Object.entries(V.VOICE)) {
    for (const key of ['lobbyIntro', 'nightFalls', 'dawn', 'winVillage', 'winWolves']) {
      assert.ok(voice[key]?.length, `${holiday}.${key}`)
      assert.ok(narratorKeys().includes(key), `${key} existe dans le narrateur`)
    }
    for (const t of voice.lobbyIntro) assert.match(t, /^🐺 \*LOUP-GAROU/, `${holiday} : titre d'ouverture`)
    for (const t of voice.winVillage) assert.match(t, /\*LE VILLAGE GAGNE !\*/)
    for (const t of voice.winWolves) assert.match(t, /\*LES LOUPS-GAROUS GAGNENT !\*/)
  }
  const gen = V.voiceOf({ id: 'custom0', label: 'Fête nationale', emojis: ['🇨🇲', '🇨🇲'], generic: true })
  assert.match(gen.lobbyIntro[0], /Bonne Fête nationale à tous/)
  assert.equal(V.voiceOf(null), null)
  assert.equal(V.voiceOf({ id: 'inconnue', label: 'X', emojis: ['🎉', '🎉'] }), null, 'fête sans voix ni modèle générique')
})

test('festiveLine : seulement pendant une fête, selon la proportion demandée', () => {
  const noel = H.holidayAt(at('2026-12-25'), on)
  assert.equal(V.festiveLine('dawn', { holiday: null }), null, 'hors fête')
  assert.equal(V.festiveLine('debate', { holiday: noel, p: 1 }), null, 'événement sans voix de fête')
  assert.equal(V.festiveLine('dawn', { holiday: noel, p: 0.6, rnd: () => false }), null, 'tirage « phrase habituelle »')
  const seen = new Set()
  for (let i = 0; i < 12; i++) seen.add(V.festiveLine('lobbyIntro', { holiday: noel, rnd: () => true }))
  assert.ok([...seen].every((t) => V.VOICE.noel.lobbyIntro.includes(t)))
  assert.equal(seen.size, V.VOICE.noel.lobbyIntro.length, 'toutes les phrases tournent, sans répétition immédiate')
})

test('hors fête (tests : HOLIDAYS=off), le narrateur n’utilise que ses phrases habituelles', () => {
  for (let i = 0; i < 40; i++) assert.ok(phrasesOf('lobbyIntro').includes(tell('lobbyIntro')))
})

test('décor : emojis aux quatre coins pendant une fête, rien sinon', () => {
  const fake = (c, x, y, size) => `<i ${c} ${x} ${y} ${size}/>`
  const noel = Date.parse('2026-12-25T11:00:00Z')
  assert.equal(
    H.festiveDecor(900, 1200, fake, noel, on),
    '<i 🎄 0 0 44/><i 🎁 856 0 44/><i 🎁 0 1156 44/><i 🎄 856 1156 44/>',
    'les deux emojis de la fête alternent aux quatre coins'
  )
  assert.equal(H.festiveDecor(900, 1200, fake, Date.parse('2026-08-10T11:00:00Z'), on), '', 'hors fête')
  assert.equal(H.festiveDecor(900, 1200, fake, noel, { enabled: false }), '', 'désactivé')
  assert.equal(H.festiveDecor(900, 1200, () => '', noel, on), '', 'emojis non chargés : aucun décor, aucune erreur')
  // HOLIDAYS=off dans l'environnement de test : une page n'a aucun décor
  assert.ok(!svgPage(400, '#fff', '').includes('<image'))
  assert.equal(typeof emojiImg, 'function')
})
