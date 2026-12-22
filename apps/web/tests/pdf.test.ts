import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildPlanPdf, type PdfScope } from '@/pdf/exportPlan'
import { EX, active, profile } from '@hunter/core/testing/fixtures'

const p = profile({ alias: 'Cazador Ñandú', experience: 'intermedio', trainingDays: [0, 1, 3, 4], priorityMuscles: ['hombros'] }), program = active(p)
describe('pdf', () => {
  const scopes: PdfScope[] = [{ kind: 'completo' }, { kind: 'semana', week: 4 }, { kind: 'dia', dayId: 'd2', week: 1 }]
  for (const format of ['movil', 'impresion'] as const) for (const scope of scopes)
    it(`${format} ${scope.kind}`, () => {
      const doc = buildPlanPdf({ program, profile: p, exercises: EX, scope, format, level: 3, rank: 'E' })
      const buf = Buffer.from(doc.output('arraybuffer'))
      expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
      expect(doc.getNumberOfPages()).toBeGreaterThan(scope.kind === 'dia' ? 0 : 4)
      expect(buf.length).toBeLessThan(900_000)
      if (process.env.PDF_OUT) { mkdirSync(process.env.PDF_OUT, { recursive: true }); writeFileSync(`${process.env.PDF_OUT}/${format}-${scope.kind}.pdf`, buf) }
    })
})
