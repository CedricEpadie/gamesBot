// À importer EN PREMIER dans chaque fichier de test : base de données et dossiers jetables, aucune écriture dans le dépôt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wolfbot-test-'))
process.env.DATA_DIR = path.join(dir, 'data')
process.env.AUTH_DIR = path.join(dir, 'auth')
process.env.ROLE_DELIVERY = 'photo'
process.env.NODE_ENV = 'test'
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
// les fêtes (décor, voix du présentateur) dépendent de la date : désactivées dans les tests, qui les testent avec des dates explicites
process.env.HOLIDAYS = 'off'
// pas de cadence d'envoi ni de quotas de groupes dans ces tests (le noyau les teste à part : test/core)
process.env.SEND_GAP_MIN_MS = '0'
process.env.SEND_GAP_MAX_MS = '0'
process.env.SEND_CHAT_GAP_MS = '0'
process.env.GROUP_CREATE_PER_DAY = '0'
process.env.GROUP_OPS_PER_HOUR = '0'
process.env.GROUP_OP_GAP_MIN_MS = '0'
process.env.GROUP_OP_GAP_MAX_MS = '0'
process.env.CORE_DB_PATH = ':memory:'
