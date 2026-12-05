import './setup.js'
process.env.INFO_DELIVERY = 'text'
process.env.TIMEZONE = 'UTC'
// La saison 1 commence le lundi de la semaine en cours (heure UTC) : le test ne dépend pas de la date du jour
const d = new Date()
const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)))
process.env.SEASON_ANCHOR = monday.toISOString().slice(0, 10)
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSock, mkPlayer, jid } from './helpers.js'

const { setSock } = await import('../../src/games/loup/whatsapp/socket.js')
const { handleCommand } = await import('../../src/games/loup/commands/index.js')
const S = await import('../../src/games/loup/persistence/stats.js')

const who = (i) => ({ jid: jid(i), dm: jid(i), ids: new Set([jid(i).split('@')[0]]), name: `Joueur${i}` })
const out = async (chat, i, text) => {
  const io = makeSock()
  setSock(io.sock)
  await handleCommand(chat, true, who(i), text, [])
  return { text: io.events.map((e) => e.text || e.caption || '').join('\n'), events: io.events }
}
const as = (i, role, alive = true) => ({ ...mkPlayer(i), role, alive })

test('/loup saison : saison 1, semaine 1/4, aucun point au début', async () => {
  const { text } = await out('sais1@g.us', 1, '/loup saison')
  assert.match(text, /Saison 1\* — semaine 1\/4/)
  assert.match(text, /Personne n’a encore marqué de point cette saison/)
})

test('/loup saison : classement des points (victoires), règle des points, sans mention', async () => {
  const chat = 'sais2@g.us'
  S.recordGame({ key: chat, nightNo: 2, players: [as(1, 'villageois'), as(2, 'loup', false), as(3, 'garde')] }, 'village')
  S.recordGame({ key: chat, nightNo: 2, players: [as(1, 'villageois'), as(2, 'loup', false), as(3, 'garde', false)] }, 'village')
  const { text, events } = await out(chat, 5, '/loup saison')
  assert.match(text, /Saison 1\* — semaine 1\/4/)
  assert.match(text, /🥇 Joueur[13] — 2 pts \(2 victoires\)/)
  assert.match(text, /Points = victoires \+ 3 par semaine de MVP \+ héritage \(20 % des points de la saison passée\)/)
  assert.ok(events.every((e) => !e.mentions?.length), 'aucune mention')
  assert.match((await out(chat, 5, '/loup saison')).text, /doucement/, 'délai anti-spam')
})
