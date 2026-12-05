// Polices embarquées (dossier fonts/) : DejaVu Sans + GNU Unifont en secours, pour que n’importe quel pseudo
// (alphabets rares, symboles, emojis…) s’affiche, quelles que soient les polices installées sur le serveur.
// Une seule configuration fontconfig privée pour les deux jeux, ajoutée aux polices du système.
// À importer AVANT « sharp » : fontconfig lit sa configuration au premier rendu de texte.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from '../paths.js'

export const FONT_DIR = path.join(ROOT, 'fonts')

try {
  if (!process.env.FONTCONFIG_FILE && fs.existsSync(FONT_DIR)) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gamesbot-fonts-')) // dossier privé (droits 700), pas de nom prévisible dans /tmp
    const conf = path.join(work, 'fonts.conf')
    fs.writeFileSync(
      conf,
      `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n` +
        `  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>\n` +
        `  <dir>${FONT_DIR}</dir>\n` +
        `  <cachedir>${path.join(work, 'cache')}</cachedir>\n</fontconfig>\n`
    )
    process.env.FONTCONFIG_FILE = conf
  }
} catch (e) {
  console.warn('[bot] polices embarquées non activées :', e.message)
}
