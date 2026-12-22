/** El motor debe dar lo mismo en la web (V8) y en Android (QuickJS), sin nada del navegador. */
process.env.TZ = 'UTC'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getQuickJS } from 'quickjs-emscripten'
import { build } from 'vite'
import { expect, it } from 'vitest'
import { runTransfer } from '@hunter/core/testing/transfer'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))

it('no usa hora, azar, idioma ni entorno propios', () => {
  const bad = /Date\.now|new Date\(\)|Math\.random|crypto|structuredClone|localeCompare|toLocale|\bIntl\b|\bwindow\b|\bdocument\b|\bnavigator\b|localStorage|from '(react|dexie|jspdf)/
  const files = readdirSync(at('../src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))
  expect(files.length).toBeGreaterThan(20)
  // Los comentarios pueden nombrarlos; el código no.
  const hits = files.flatMap((f) => readFileSync(at(`../src/${f}`), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').split('\n').filter((l) => bad.test(l)).map((l) => `${f}: ${l.trim().slice(0, 100)}`))
  expect(hits).toEqual([])
})

it('QuickJS da los mismos resultados de referencia', async () => {
  const out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: true, target: 'es2020', lib: { entry: at('../testing/bundle.ts'), formats: ['iife'], name: 'T' } } })
  const chunk = (Array.isArray(out) ? out[0] : out) as { output: { code: string }[] }
  const vm = (await getQuickJS()).newContext()
  const run = (code: string): string => { const r = vm.evalCode(code); if (r.error) { const e = vm.dump(r.error); throw new Error(`QuickJS: ${e.message}\n${e.stack}`) } const v = vm.dump(r.value); r.value.dispose(); return v }
  try {
    run(chunk.output[0].code.replace(/^var T=/, 'globalThis.T=') + ';"ok"')
    const cases: Record<string, string> = JSON.parse(run('JSON.stringify(T.runCases())'))
    const got = Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex').slice(0, 24)]))
    expect(got).toEqual(JSON.parse(readFileSync(at('../../../spec/golden/engine.json'), 'utf8')))
    expect(Object.keys(got).length).toBeGreaterThan(150)
    expect(run('T.runTransfer(2)')).toBe(runTransfer(2))
    if (process.env.MEDIR) for (const n of [13, 39]) { const t = Date.now(); run(`T.runTransfer(${n})`); const q = Date.now(); runTransfer(n); console.log(`${n * 12} sesiones, dos equipos ida y vuelta: QuickJS ${q - t} ms, V8 ${Date.now() - q} ms`) }
  } finally { vm.dispose() }
}, 60_000)
