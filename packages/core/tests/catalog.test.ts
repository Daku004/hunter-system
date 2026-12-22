import { describe, expect, it } from 'vitest'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { needsWeight } from '@hunter/core/lib/units'
import { POSES } from '@hunter/core/illustrations/poses'
import { exerciseSchema } from '@hunter/core/domain/schemas'

describe('catálogo', () => {
  it('tiene ids únicos, datos válidos e ilustración para todos', () => {
    expect(new Set(BASE_EXERCISES.map((e) => e.id)).size).toBe(BASE_EXERCISES.length)
    for (const e of BASE_EXERCISES) {
      expect(() => exerciseSchema.parse(e)).not.toThrow()
      expect(POSES[e.id], `postura de ${e.id}`).toBeDefined()
      expect(e.steps.length).toBeGreaterThanOrEqual(3)
      expect(e.mistakes.length).toBeGreaterThanOrEqual(2)
      if (needsWeight(e)) expect(e.startCoef, e.id).toBeGreaterThan(0)
    }
  })
})
