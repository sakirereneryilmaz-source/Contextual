import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'))
const destinationRoot = join(projectRoot, 'src/renderer/public/pdfjs')

mkdirSync(destinationRoot, { recursive: true })

for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const source = join(pdfjsRoot, folder)
  if (!existsSync(source)) {
    console.warn(`[pdfjs] optional asset folder not found: ${folder}`)
    continue
  }
  cpSync(source, join(destinationRoot, folder), { recursive: true, force: true })
}

console.log('[pdfjs] copied cMaps, standard fonts, wasm and color profiles for offline PDF support.')
