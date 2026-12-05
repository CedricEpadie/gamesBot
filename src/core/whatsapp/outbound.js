// Cadence des envois : toutes les écritures vers WhatsApp (messages, éditions, suppressions, effacement de conversation)
// passent par UNE file d'attente. Un humain n'envoie pas 20 messages à la seconde, et les rafales sont le premier signal
// d'automatisation repéré par WhatsApp. La file impose :
//  • un écart minimal aléatoire entre deux envois, tous groupes confondus ;
//  • un écart minimal entre deux envois vers un même chat ;
//  • une pause automatique, de plus en plus longue, dès que WhatsApp signale une limite (« rate-overlimit », 429).
// Les opérations sur les groupes (créer, ajouter, retirer…) ont en plus des QUOTAS stricts : voir governGroupOp.
import { AsyncLocalStorage } from 'node:async_hooks'
import { core } from '../../config.js'
import { sleep, jitterMs } from '../utils.js'
import { alertNow } from '../alerts.js'

const JOB_TIMEOUT_MS = 60_000 // un envoi qui ne revient pas ne doit pas bloquer la file
const RATE_LIMIT = /rate[- ]?overlimit|too many|429|rate limit/i

let tail = Promise.resolve()
let lastAt = 0
let pausedUntil = 0
let strikes = 0
let lastWarnAt = 0
const lastByChat = new Map()
const inJob = new AsyncLocalStorage() // un envoi lancé DEPUIS un envoi de la file s'exécute tout de suite (sinon : interblocage)

export const isRateLimited = (e) => e?.output?.statusCode === 429 || e?.data === 429 || RATE_LIMIT.test(String(e?.message || ''))

const penalise = () => {
  strikes++
  const waitMs = Math.min(10 * 60_000, 30_000 * 2 ** (strikes - 1))
  pausedUntil = Date.now() + waitMs
  console.warn(`[bot] WhatsApp signale une limite d'envoi : tous les envois sont suspendus ${Math.round(waitMs / 1000)} s`)
  alertNow('rate-limit', `⚠️ WhatsApp a signalé une limite d'envoi : envois suspendus ${Math.round(waitMs / 1000)} s. Si cela se répète, réduis MAX_GROUPS et le nombre de parties simultanées.`, { cooldownMin: 30 }).catch(() => {})
}

const withTimeout = (p) => {
  let timer
  const guard = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error('envoi sans réponse (délai dépassé)')), JOB_TIMEOUT_MS)
  })
  return Promise.race([p, guard]).finally(() => clearTimeout(timer))
}

// Exécute fn() à son tour dans la file. Rejette comme fn() ; une limite WhatsApp déclenche la pause.
export const paced = (chat, fn) => {
  if (inJob.getStore()) return Promise.resolve().then(fn)
  const { gapMinMs, gapMaxMs, chatGapMs } = core.antiban
  const job = async () => {
    const now = Date.now()
    const gap = jitterMs(gapMinMs / 1000, gapMaxMs / 1000)
    const wait = Math.max(lastAt + gap - now, (lastByChat.get(chat) || 0) + chatGapMs - now, pausedUntil - now, 0)
    if (wait > 20_000 && Date.now() - lastWarnAt > 60_000) {
      lastWarnAt = Date.now()
      console.warn(`[bot] file d'envoi saturée : prochain message dans ${Math.round(wait / 1000)} s (trop de parties en même temps pour la cadence anti-bannissement)`)
    }
    if (wait > 0) await sleep(wait)
    lastAt = Date.now()
    lastByChat.set(chat, lastAt)
    try {
      const r = await withTimeout(inJob.run(true, () => Promise.resolve().then(fn)))
      strikes = 0
      return r
    } catch (e) {
      if (isRateLimited(e)) penalise()
      throw e
    }
  }
  const run = tail.then(job)
  tail = run.catch(() => {})
  if (lastByChat.size > 500) for (const k of lastByChat.keys()) { lastByChat.delete(k); if (lastByChat.size <= 250) break }
  return run
}

// ───────── Quotas des opérations de groupe ─────────
export class GroupQuotaError extends Error {
  constructor(message) {
    super(message)
    this.name = 'GroupQuotaError'
  }
}
const essential = new AsyncLocalStorage() // nettoyage (dissoudre un groupe) : jamais bloqué par les quotas, mais toujours espacé
export const essentialGroupOps = (fn) => essential.run(true, fn)
const creations = [] // dates des créations de groupe (24 h glissantes)
const operations = [] // dates de toutes les opérations de groupe (1 h glissante)
let lastGroupOp = 0

const prune = (list, windowMs, now) => {
  while (list.length && now - list[0] > windowMs) list.shift()
}

// À appeler AVANT chaque opération structurelle (créer un groupe, ajouter/retirer des membres, lien d'invitation, quitter).
// Refuse (GroupQuotaError) au-delà des quotas, sinon espace les opérations de quelques secondes : jamais de rafale d'ajouts.
// kind : 'create' (création d'un groupe) ou 'op' (autre opération).
export const governGroupOp = async (kind, now = Date.now()) => {
  const q = core.groupOps
  prune(creations, 24 * 3_600_000, now)
  prune(operations, 3_600_000, now)
  const bypass = !!essential.getStore()
  if (!bypass && kind === 'create' && q.createPerDay > 0 && creations.length >= q.createPerDay) {
    alertNow('group-quota-day', `⚠️ Quota atteint : ${q.createPerDay} groupes créés en 24 h (GROUP_CREATE_PER_DAY). Les parties concernées continuent sans groupe secret.`, { cooldownMin: 120 }).catch(() => {})
    throw new GroupQuotaError(`quota de créations de groupes atteint (${q.createPerDay} par 24 h)`)
  }
  if (!bypass && q.opsPerHour > 0 && operations.length >= q.opsPerHour) {
    alertNow('group-quota-hour', `⚠️ Quota atteint : ${q.opsPerHour} opérations de groupe en 1 h (GROUP_OPS_PER_HOUR). Les ajouts et retraits sont refusés jusqu'à la prochaine heure.`, { cooldownMin: 60 }).catch(() => {})
    throw new GroupQuotaError(`quota d'opérations de groupe atteint (${q.opsPerHour} par heure)`)
  }
  if (kind === 'create') creations.push(now)
  operations.push(now)
  // Écart minimal aléatoire entre deux opérations (réservé tout de suite, pour que des appels simultanés se mettent en file)
  const gap = jitterMs(q.gapMinMs / 1000, q.gapMaxMs / 1000)
  const start = Math.max(now, lastGroupOp + gap)
  lastGroupOp = start
  if (start > now) await sleep(start - now)
}

export const groupOpsUsage = (now = Date.now()) => {
  prune(creations, 24 * 3_600_000, now)
  prune(operations, 3_600_000, now)
  return { creationsToday: creations.length, opsLastHour: operations.length }
}

export const _resetOutbound = () => {
  tail = Promise.resolve()
  lastAt = 0
  pausedUntil = 0
  strikes = 0
  lastByChat.clear()
  creations.length = 0
  operations.length = 0
  lastGroupOp = 0
}

// Mémoire des derniers messages envoyés : Baileys en a besoin pour répondre quand un destinataire demande un renvoi
// (« En attente de ce message »). Sans elle, ces demandes échouent et se répètent.
const sentStore = new Map()
const STORE_MAX = 300
export const rememberSent = (sent) => {
  const id = sent?.key?.id
  if (!id || !sent.message) return
  sentStore.set(id, sent.message)
  if (sentStore.size > STORE_MAX) sentStore.delete(sentStore.keys().next().value)
}
export const getMessage = async (key) => sentStore.get(key?.id)
