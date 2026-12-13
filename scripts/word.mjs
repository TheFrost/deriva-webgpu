// Bakes the letters of the title: node scripts/word.mjs  →  public/deriva-msdf.png and src/letters.json
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
const { Msdfgen } = require('msdfgen-wasm')

const WORD = 'DERIVA', WEIGHT = 200, TRACKING = .17   // ems between letters
const options = { size: 128, range: 8 }
const here = path => new URL('../' + path, import.meta.url)

const msdf = await Msdfgen.create(await readFile(here('node_modules/msdfgen-wasm/wasm/msdfgen.wasm')))
msdf.loadFont(await readFile(here(`node_modules/@fontsource/inter/files/inter-latin-${WEIGHT}-normal.woff`)))
msdf.loadGlyphs([...new Set(WORD)].map(c => c.codePointAt(0)))
const bins = msdf.packGlyphs(options, { maxWidth: 512, maxHeight: 512, padding: 2, pot: false, smart: true, allowRotation: false })
if (bins.length !== 1) throw new Error('The letters do not fit one texture')
const [bin] = bins
const round = v => +v.toFixed(5)
// One quad per letter, in ems: x and y of its lower left corner, width, height, and the same box in texture pixels.
const letters = []
let pen = 0, left, right, cap
for (const [i, c] of [...WORD].entries()) {
  const { glyph, msdfData, x, y, width, height } = bin.rects.find(r => r.glyph.unicode === c.codePointAt(0))
  letters.push([pen - msdfData.xTranslate, -msdfData.yTranslate, width / options.size, height / options.size, x, y, width, height].map(round))
  left ??= pen + glyph.left
  right = pen + glyph.right
  cap = glyph.top
  const kern = glyph.kerning.find(([next]) => next.unicode === WORD.codePointAt(i + 1))?.[1] ?? 0
  pen += glyph.advance + kern + TRACKING
}
const meta = { atlas: [bin.width, bin.height], range: options.range, left: round(left), right: round(right), cap: round(cap), letters }
await writeFile(here('src/letters.json'), JSON.stringify(meta).replaceAll('[[', '[\n  [').replaceAll('],[', '],\n  [') + '\n')
await writeFile(here('public/deriva-msdf.png'), msdf.createAtlasImage(bin))
