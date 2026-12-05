import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { boot, PL, G } from './helpers.mjs'

const b = await boot()
const m = await import('../../src/games/imposteur/core/maintenance.js')
const { config } = await import('../../src/games/imposteur/config.js')

test('idleStatus : parties en cours lues dans le battement, inconnu si ancien ou périmé', () => {
  const now = 1_000_000
  assert.deepEqual(m.idleStatus({ ts: now - 1000, games: 0 }, now), { known: true, games: 0 })
  assert.deepEqual(m.idleStatus({ ts: now - 1000, games: 3 }, now), { known: true, games: 3 })
  assert.equal(m.idleStatus({ ts: now - 1000 }, now).known, false, 'ancienne version : pas de compteur')
  assert.equal(m.idleStatus({ ts: now - 600_000, games: 0 }, now).known, false, 'battement périmé')
  assert.equal(m.idleStatus(null, now).known, false)
})

test('verrou de maintenance : plus de nouvelle partie tant qu’il est frais, il expire seul', async () => {
  m.writeLock(Date.now())
  assert.ok(m.maintenanceActive())
  b.mark()
  await b.send(G, PL[0], '/imposteur')
  assert.ok(b.has(/mise à jour du bot est sur le point de démarrer/))
  b.mark()
  await b.send(G, PL[1], '/imposteur revanche')
  assert.ok(b.has(/mise à jour du bot est sur le point de démarrer/))
  await b.advance(m.LOCK_TTL_MS + 1000)
  assert.ok(!m.maintenanceActive(), 'verrou expiré')
  b.mark()
  await b.send(G, PL[0], '/imposteur')
  assert.ok(b.has(/L’IMPOSTEUR/), 'la partie s’ouvre à nouveau')
  await b.send(G, PL[0], '/imposteur stop')
  m.writeLock(Date.now())
  m.clearLock()
  assert.ok(!m.maintenanceActive(), 'effacé au démarrage')
})

test('le battement de cœur compte les parties en cours', async () => {
  const { touchHeartbeat } = await import('../../src/games/imposteur/core/heartbeat.js')
  b.mark()
  await b.send(G, PL[0], '/imposteur')
  touchHeartbeat()
  const hb = JSON.parse(fs.readFileSync(path.join(config.data.dir, '.heartbeat'), 'utf8'))
  assert.equal(hb.games, 1)
  await b.send(G, PL[0], '/imposteur stop')
  const hb2 = JSON.parse(fs.readFileSync(path.join(config.data.dir, '.heartbeat'), 'utf8'))
  assert.equal(hb2.games, 0)
})

// Le vrai script, dans un vrai processus
const run = (games, args) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idle-'))
  fs.writeFileSync(path.join(dir, '.heartbeat'), JSON.stringify({ ts: new Date().getTime(), connected: true, since: 0, games }))
  const t0 = new Date().getTime()
  const r = spawnSync(process.execPath, ['scripts/wait-idle.mjs', ...args], { env: { ...process.env, DATA_DIR: dir, AUTH_DIR: path.join(dir, 'auth') }, encoding: 'utf8', timeout: 30_000 })
  return { ...r, ms: new Date().getTime() - t0, locked: fs.existsSync(path.join(dir, '.maintenance')) }
}

test('scripts/wait-idle.mjs : rapide si aucune partie, expire après --max sinon, pose le verrou', () => {
  const idle = run(0, ['--max', '30', '--poll', '1'])
  assert.equal(idle.status, 0)
  assert.match(idle.stdout, /Aucune partie en cours/)
  assert.ok(idle.locked)
  const busy = run(2, ['--max', '2', '--poll', '1'])
  assert.equal(busy.status, 0, 'sort toujours avec 0 : le déploiement continue')
  assert.match(busy.stdout, /Délai dépassé.*2 partie/)
  assert.ok(busy.ms >= 1900)
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'idle-'))
  fs.writeFileSync(path.join(old, '.heartbeat'), JSON.stringify({ ts: new Date().getTime(), connected: true, since: 0 }))
  const r = spawnSync(process.execPath, ['scripts/wait-idle.mjs', '--max', '5'], { env: { ...process.env, DATA_DIR: old }, encoding: 'utf8' })
  assert.match(r.stdout, /inconnu/)
})
