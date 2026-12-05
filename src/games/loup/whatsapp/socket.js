// 🔗 Socket WhatsApp : la FAÇADE protégée du noyau (src/core/whatsapp/socket.js).
// Toutes les écritures passent par la file d’envoi anti-bannissement, et les opérations de groupe par des quotas stricts.
export { sock } from '../../../core/whatsapp/socket.js'
// Vrai tant que le bot est connecté à WhatsApp (les tâches planifiées n’envoient rien hors connexion)
export { isConnected } from '../../../core/heartbeat.js'
// Branchement d’un socket (utilisé par les tests : faux WhatsApp) et de l’état de connexion
export { setSocket as setSock } from '../../../core/whatsapp/socket.js'
export { setConnected } from '../../../core/heartbeat.js'
