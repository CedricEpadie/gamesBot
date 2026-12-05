// Petite base SQLite du noyau (groupes servis). Chaque jeu a sa propre base : voir src/games/<jeu>/.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { core } from '../config.js'

let db = null
export const coreDb = () => {
  if (db) return db
  const file = process.env.CORE_DB_PATH || path.join(core.dataDir, 'core.db') // « :memory: » pour les tests
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  db.exec('CREATE TABLE IF NOT EXISTS admitted (group_jid TEXT PRIMARY KEY, at INTEGER NOT NULL)')
  return db
}
export const closeCoreDb = () => {
  try {
    db?.close()
  } catch {}
  db = null
}
