/** Genera docs/ilustraciones.html con todas las posturas: npm run sheet */
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { POSES } from '@hunter/core/illustrations/poses'
import { draw } from '@hunter/core/illustrations/engine'
import { DARK_INKS, primsToSvg } from '@hunter/core/illustrations/svg'

it('hoja de contactos', () => {
  const cells = BASE_EXERCISES.filter((e) => !process.env.ONLY || e.id in POSES && BASE_EXERCISES.indexOf(e) >= BASE_EXERCISES.length - 19).map((e) => {
    const p = POSES[e.id]
    const f = (k: 'a' | 'b') => `<svg viewBox="0 0 200 160" width="150">${primsToSvg(draw(p[k], p.gear, e.primary, e.secondary), DARK_INKS)}</svg>`
    return `<div style="background:#0d1426;border:1px solid #223;width:304px"><b>${e.id}</b><br>${f('a')}${f('b')}</div>`
  }).join('')
  writeFileSync(new URL('../../../docs/ilustraciones.html', import.meta.url), `<meta charset=utf8><body style="background:#070a14;color:#cde;font:12px sans-serif;margin:4px;display:flex;flex-wrap:wrap;gap:4px">${cells}`)
})
