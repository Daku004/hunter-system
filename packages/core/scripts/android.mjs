/** Prepara el motor para Android: JavaScript empaquetado, comprobación con sus resultados de referencia y clases Kotlin. Lo ejecuta Gradle. */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url)), [assets, check, sources] = process.argv.slice(2)
if (!sources) throw new Error('Uso: android.mjs <assets> <assets de comprobación> <fuentes Kotlin>')
const pack = async (entry, name, file) => {
  const out = await build({ root, configFile: false, logLevel: 'error', build: { write: false, minify: true, target: 'es2020', lib: { entry: join(root, entry), formats: ['iife'], name } } })
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${(Array.isArray(out) ? out[0] : out).output[0].code}`)
}
await Promise.all([pack('src/index.ts', 'HunterCore', join(assets, 'hunter-core.js')), pack('testing/bundle.ts', 'HunterCheck', join(check, 'hunter-check.js'))])
copyFileSync(join(root, '../../spec/golden/engine.json'), join(check, 'engine.json'))
const vite = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } })
const { kotlin } = await vite.ssrLoadModule('/scripts/kotlin.ts')
const file = join(sources, 'app/hunter/core/model/Model.kt')
mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, kotlin('app.hunter.core.model'))
await vite.close()
