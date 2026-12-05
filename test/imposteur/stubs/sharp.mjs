// Faux « sharp » : renvoie le SVG tel quel. globalThis.__renderFail = true simule un moteur d'images en panne.
export default (buf) => ({
  jpeg: () => ({
    toBuffer: async () => {
      if (globalThis.__renderFail) throw new Error('moteur en panne')
      return buf
    },
  }),
})
