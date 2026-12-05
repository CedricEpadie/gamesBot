// Les deux jeux démarrés ensemble : aiguillage des commandes, un seul jeu par groupe, plafond de groupes, raccourcis supprimés.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boot, G, PL } from '../imposteur/helpers.mjs'

const G2 = '120363000000000002@g.us'
const G3 = '120363000000000003@g.us'
const b = await boot({ env: { GAMES: 'loup,imposteur', MAX_GROUPS: '2', ROLE_DELIVERY: 'text', INFO_DELIVERY: 'text' } })
const { allGames } = await import('../../src/core/registry.js')
const { isDuplicate, _resetSeen, commandWordOf } = await import('../../src/core/router.js')
const say = async (chat, from, text, mentions = []) => {
  b.mark()
  await b.send(chat, from, text, mentions)
  await b.advance(3000)
  return b.texts().join('\n')
}

test('les deux jeux sont enregistrés, sous leurs noms', () => {
  assert.deepEqual(allGames().map((g) => g.id).sort(), ['imposteur', 'loup'])
})

test('/jeux : le menu liste les deux jeux et le classement général', async () => {
  const t = await say(G, PL[0], '/jeux')
  assert.match(t, /Loup-Garou/)
  assert.match(t, /Imposteur/)
  assert.match(t, /\/classement/)
})

test('chaque jeu répond sous son nom : /loup ouvre le Loup-Garou', async () => {
  const t = await say(G, PL[0], '/loup')
  assert.match(t, /\/loup join/)
  assert.doesNotMatch(t, /\/imposteur join/)
})

test('un seul jeu par groupe : /imposteur est refusé tant que le Loup-Garou occupe le groupe', async () => {
  const t = await say(G, PL[1], '/imposteur')
  assert.match(t, /Une partie de \*Loup-Garou\* occupe déjà ce groupe/)
  assert.doesNotMatch(t, /\/imposteur join/)
})

test('consulter reste possible : /imposteur aide fonctionne pendant une partie de Loup-Garou', async () => {
  const t = await say(G, PL[1], '/imposteur aide')
  assert.doesNotMatch(t, /occupe déjà/)
  assert.match(t, /imposteur/i)
})

test('un autre groupe n’est pas concerné : /imposteur y ouvre une partie', async () => {
  const t = await say(G2, PL[1], '/imposteur')
  assert.match(t, /\/imposteur join/)
})

test('annuler libère le groupe : après /loup stop, /imposteur s’ouvre', async () => {
  await say(G, PL[0], '/loup stop')
  const t = await say(G, PL[1], '/imposteur')
  assert.match(t, /\/imposteur join/)
  assert.doesNotMatch(t, /occupe déjà/)
})

test('et inversement : /loup est refusé pendant une partie d’Imposteur', async () => {
  const t = await say(G, PL[2], '/loup')
  assert.match(t, /Une partie de \*L’Imposteur\* occupe déjà ce groupe/)
})

test('plafond MAX_GROUPS=2 : le troisième groupe reçoit UN message, puis le silence', async () => {
  const t1 = await say(G3, PL[0], '/jeux')
  assert.match(t1, /déjà actif dans 2 groupes/)
  const t2 = await say(G3, PL[0], '/loup')
  assert.equal(t2, '', 'un seul message d’explication par groupe')
})

test('anciens raccourcis supprimés : /top, /join, /go, /stats ne font plus rien', async () => {
  await say(G, PL[1], '/imposteur stop') // plus de salle d’attente : pas de compte à rebours qui parle pendant le test
  await say(G2, PL[1], '/imposteur stop')
  for (const c of ['/top', '/join', '/go', '/stats', '/vote', '/aide', '/regles', '/xyz']) {
    assert.equal(await say(G, PL[3], c), '', `${c} doit être ignoré`)
  }
})

test('/classement : message clair quand personne n’a encore gagné, et délai anti-spam', async () => {
  const t = await say(G, PL[0], '/classement')
  assert.match(t, /CLASSEMENT GÉNÉRAL/)
  assert.match(t, /Personne n’a encore joué/)
  const t2 = await say(G, PL[0], '/classement')
  assert.match(t2, /Doucement/)
  const t3 = await say(G, PL[0], '/classement')
  assert.equal(t3, '', 'l’avertissement n’est donné qu’une fois')
})

test('en privé : /loup renvoie vers un groupe, les commandes communes aussi', async () => {
  const t = await say(PL[0], PL[0], '/loup')
  assert.match(t, /se joue dans un groupe/)
})

test('doublons : un même message reçu deux fois n’est traité qu’une fois', () => {
  _resetSeen()
  const m = { key: { remoteJid: G, id: 'ABC' } }
  assert.equal(isDuplicate(m), false)
  assert.equal(isDuplicate(m), true)
  assert.equal(isDuplicate({ key: { remoteJid: G } }), false, 'sans identifiant : jamais un doublon')
})

test('mot de commande : après le préfixe, en minuscules', () => {
  assert.equal(commandWordOf('/Loup join'), 'loup')
  assert.equal(commandWordOf('/ imposteur'), 'imposteur')
  assert.equal(commandWordOf('bonjour'), null)
})
