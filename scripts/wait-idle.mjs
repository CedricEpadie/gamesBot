// Attend que plus aucune partie ne soit en cours avant un redémarrage (utilisé par le déploiement GitHub Actions) :
//   docker compose exec -T bot node scripts/wait-idle.mjs --max 900
// Pose le verrou de maintenance (plus de nouvelles parties) puis attend ; sort toujours avec le code 0 (au pire après --max secondes :
// les parties encore en cours sont alors gelées puis reprises par le bot au redémarrage).
import fs from 'node:fs'
import path from 'node:path'
const { core } = await import('../src/config.js')
const { writeLock, idleStatus } = await import('../src/core/maintenance.js')

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? Number(process.argv[i + 1]) || fallback : fallback
}
const maxS = arg('max', 900)
const pollS = arg('poll', 5)
const started = Date.now()
let calm = 0
let lastLog = 0

const beat = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(core.dataDir, '.heartbeat'), 'utf8'))
  } catch {
    return null
  }
}

while (true) {
  writeLock()
  const st = idleStatus(beat())
  const waited = Math.round((Date.now() - started) / 1000)
  if (!st.known) {
    console.log('État des parties inconnu (ancienne version du bot ?) : mise à jour immédiate.')
    break
  }
  if (st.games === 0) {
    calm++
    if (calm >= 2) {
      console.log(`Aucune partie en cours (après ${waited} s) : on peut mettre à jour.`)
      break
    }
  } else {
    calm = 0
    if (waited - lastLog >= 30 || lastLog === 0) {
      console.log(`  ${st.games} partie(s) en cours, attente… (${waited} s / ${maxS} s)`)
      lastLog = waited
    }
  }
  if (waited >= maxS) {
    console.log(`Délai dépassé (${maxS} s) : mise à jour malgré ${st.games} partie(s) en cours — elles seront gelées puis reprises.`)
    break
  }
  await new Promise((r) => setTimeout(r, pollS * 1000))
}
process.exit(0)
