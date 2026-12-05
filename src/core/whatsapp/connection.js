// Connexion WhatsApp (Baileys) : QR / code de jumelage, reconnexion calme, réception des messages.
// Une SEULE connexion pour tous les jeux : plus de sessions qui se disputent le même numéro.
import fs from 'node:fs'
import makeWASocket, { useMultiFileAuthState, fetchLatestBaileysVersion, fetchLatestWaWebVersion, Browsers } from '@whiskeysockets/baileys'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { core } from '../../config.js'
import { num } from '../utils.js'
import { setSocket } from './socket.js'
import { reconnectPlan, backupAuthDir } from './session.js'
import { cachedGroupMetadata, wireGroupCache } from './groupcache.js'
import { getMessage } from './outbound.js'
import { participatingGroups } from './groups.js'
import { setConnected, downForMs } from '../heartbeat.js'
import { queueAlert, flushAlerts, appVersion } from '../alerts.js'
import { allGames } from '../registry.js'
import { onMessage } from '../router.js'

const { authDir, pairingNumber, prefix } = core
let pairingRequested = false
let opened = false // le premier « open » du lancement : démarrage (les jeux reprennent leurs parties)
let attempts = 0 // échecs de connexion consécutifs (délai croissant)
let generation = 0 // numéro de la connexion active : les événements d’une ancienne connexion sont ignorés
let reconnectTimer = null

// Relance la connexion dans `delayMs` ; si le démarrage échoue (réseau, fichiers de session…), on réessaie au lieu de rester déconnecté
const scheduleReconnect = (delayMs) =>
  setTimeout(() => {
    startConnection().catch((e) => {
      attempts++
      const wait = Math.min(60_000, 5_000 * attempts)
      console.error(`[bot] reconnexion impossible (${e.message}), nouvel essai dans ${Math.round(wait / 1000)} s`)
      clearTimeout(reconnectTimer)
      reconnectTimer = scheduleReconnect(wait)
    })
  }, delayMs)

// Version de WhatsApp Web annoncée à WhatsApp. WhatsApp refuse (erreur 405, aucun QR) une version trop ancienne ;
// la constante de Baileys peut être en retard, donc on interroge d’abord WhatsApp Web en direct, puis on se rabat sur Baileys.
let versionCache = null // { version, at } : la version n’est relue qu’au plus toutes les 6 h (ou après un refus 405)
const VERSION_TTL_MS = 6 * 3_600_000
const resolveWaVersion = async () => {
  if (versionCache && Date.now() - versionCache.at < VERSION_TTL_MS) return versionCache.version
  const keep = (version) => {
    if (version) versionCache = { version, at: Date.now() }
    return version
  }
  try {
    const live = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) })
    if (live?.isLatest && Array.isArray(live.version)) {
      console.log(`[bot] version WhatsApp Web : ${live.version.join('.')}`)
      return keep(live.version)
    }
  } catch (e) {
    console.warn('Version WhatsApp Web en direct introuvable :', e.message)
  }
  try {
    const { version } = await fetchLatestBaileysVersion()
    return keep(version)
  } catch (e) {
    console.warn('Version WhatsApp Web introuvable, version par défaut utilisée :', e.message)
    return undefined
  }
}

export const startConnection = async () => {
  const { state, saveCreds } = await useMultiFileAuthState(authDir)
  const version = await resolveWaVersion()

  const current = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false, // pas de présence « en ligne » permanente
    syncFullHistory: false, // pas d’historique synchronisé
    cachedGroupMetadata, // évite une requête de métadonnées à chaque message envoyé dans un groupe
    getMessage, // permet de répondre aux demandes de renvoi des destinataires
  })
  setSocket(current)
  const mine = ++generation

  current.ev.on('creds.update', saveCreds)
  wireGroupCache(current.ev)

  current.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (mine !== generation) return
    if (qr) {
      if (pairingNumber && !state.creds.registered) {
        if (!pairingRequested) {
          pairingRequested = true
          try {
            const code = await current.requestPairingCode(pairingNumber)
            console.log(`\n🔗 Code de jumelage : ${code}\nWhatsApp → Appareils connectés → Connecter un appareil → Lier avec le numéro de téléphone.\n`)
          } catch (e) {
            pairingRequested = false
            console.error('Impossible d’obtenir le code de jumelage :', e.message)
          }
        }
      } else {
        console.log('\n📱 Scanne ce QR code avec WhatsApp → Appareils connectés :\n')
        qrcode.generate(qr, { small: true })
      }
    }

    if (connection === 'open') {
      pairingRequested = false
      attempts = 0
      const downMin = Math.round(downForMs() / 60_000)
      const first = !opened
      opened = true
      setConnected(true)
      participatingGroups().catch(() => {}) // charge la liste et le cache des groupes une fois, dès la connexion
      console.log(`✅ Bot connecté (${num(current.user?.id)}). Préfixe : ${prefix} • Jeux : ${allGames().map((g) => g.label).join(', ')}`)
      // Alertes aux admins : démarrage, ou retour après une coupure d'au moins 10 min
      if (first) queueAlert('start', `✅ Bot de jeux v${appVersion()} démarré et connecté (${allGames().map((g) => g.label).join(', ')}).`, { cooldownMin: 0 })
      else if (downMin >= 10) queueAlert('back', `✅ Bot reconnecté après ${downMin} min de coupure.`, { cooldownMin: 0 })
      flushAlerts().catch(() => {})
      for (const g of allGames()) {
        Promise.resolve()
          .then(() => g.onConnected?.({ first }))
          .catch((e) => console.error(`[bot] ${g.id} : connexion :`, e))
      }
    }

    if (connection === 'close') {
      pairingRequested = false
      setConnected(false)
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === 405) versionCache = null // version refusée : on la relira en direct
      const plan = reconnectPlan(code, attempts++)
      if (plan.relink) {
        const saved = backupAuthDir(authDir)
        console.error(`🔒 ${plan.note}. Session ${saved ? `sauvegardée dans ${saved} puis ` : ''}supprimée.`)
        fs.rmSync(authDir, { recursive: true, force: true })
        queueAlert('relink', '🔒 La session WhatsApp avait été invalidée (401) puis reliée : les parties en cours ont continué, mais vérifie que tout fonctionne.', { cooldownMin: 0 })
        attempts = 0
      } else {
        console.warn(`⚠️ ${plan.note} — reconnexion dans ${Math.round(plan.delayMs / 1000)} s (essai ${attempts})`)
      }
      clearTimeout(reconnectTimer)
      reconnectTimer = scheduleReconnect(plan.delayMs)
    }
  })

  current.ev.on('messages.upsert', async ({ messages, type }) => {
    if (mine !== generation || type !== 'notify') return
    for (const m of messages) {
      try {
        await onMessage(m)
      } catch (e) {
        console.error('[bot] erreur :', e)
      }
    }
  })
}
