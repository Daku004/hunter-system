import { describe, expect, it } from 'vitest'
import { dayMinutes, generateProgram } from '@hunter/core/training/generator'
import { conflicts } from '@hunter/core/training/selection'
import { buildSchedule, pickDays, remapWeekdays } from '@hunter/core/training/schedule'
import { weekday } from '@hunter/core/lib/dates'
import { programSchema, type Equipment, type Goal, GOALS } from '@hunter/core/domain/schemas'
import { ENV, EX, MAP, active, invOf, profile } from '@hunter/core/testing/fixtures'

const gen = (p = profile()) => generateProgram({ profile: p, exercises: EX, env: ENV, inventory: invOf(p), startDate: '2026-01-07', cycle: 1 })
describe('generador', () => {
  it('respeta equipo, limitaciones, exclusiones y tiempo en muchas combinaciones', () => {
    const kits: Equipment[][] = [[], ['mancuernas'], ['banda'], ['mancuernas', 'banco'], ['barra', 'rack', 'banco'], ['maquinas', 'poleas'], ['barra', 'rack', 'mancuernas', 'banco', 'poleas', 'maquinas', 'dominadas', 'paralelas', 'kettlebell', 'banda']]
    let count = 0
    for (const equipment of kits) for (const experience of ['principiante', 'intermedio', 'avanzado'] as const) for (const goal of GOALS) for (const days of [1, 2, 3, 4, 5, 6]) for (const sessionMinutes of [30, 60, 90]) for (const limitations of [{}, { rodilla: 2, lumbar: 1 }, { hombro: 2 }] as const) {
      const p = profile({ equipment, experience, goals: [goal as Goal], trainingDays: [0, 1, 2, 3, 4, 5].slice(0, days), sessionMinutes, limitations })
      const r = gen(p), inv = invOf(p)
      for (const d of r.days) {
        expect(d.items.length).toBeGreaterThan(0)
        expect(new Set(d.items.map((i) => i.exerciseId)).size).toBe(d.items.length)
        for (const i of d.items) { expect(conflicts(MAP.get(i.exerciseId)!, p, inv)).toEqual([]); expect(i.repMin).toBeLessThanOrEqual(i.repMax) }
        expect(dayMinutes(d, MAP)).toBeLessThanOrEqual(sessionMinutes + 1)
      }
      count++
    }
    expect(count).toBe(7 * 3 * 6 * 6 * 3 * 3)
  })
  it('produce datos válidos y calendario coherente', () => {
    const r = gen()
    expect(() => programSchema.parse(r)).not.toThrow()
    expect(r.schedule).toHaveLength(12)
    expect(r.schedule[0].date).toBe('2026-01-07')
    expect(r.schedule.every((s) => [0, 2, 4].includes(weekday(s.date)))).toBe(true)
  })
  it('no inventa cargas sin peso corporal', () => {
    const r = gen(profile({ bodyWeightKg: undefined }))
    expect(r.days.flatMap((d) => d.items).every((i) => i.weightKg === null && i.weightSource === 'por-calibrar')).toBe(true)
    expect(r.warnings.join()).toContain('No hay datos suficientes')
  })
  it('limita los días de un principiante y avisa', () => {
    const r = gen(profile({ trainingDays: [0, 1, 2, 3, 4, 5] }))
    expect(r.days).toHaveLength(4)
    expect(r.warnings[0]).toContain('6 días')
  })
  it('reparte días y reprograma solo lo pendiente', () => {
    expect(pickDays([0, 1, 2, 3, 4], 3)).toEqual([0, 2, 4])
    const p = active(profile())
    const moved = remapWeekdays(p, [], [1, 3, 5], '2026-01-12')
    expect(moved.filter((s) => s.date < '2026-01-12')).toEqual(p.schedule.filter((s) => s.date < '2026-01-12'))
    expect(moved.filter((s) => s.date > '2026-01-12').every((s) => [1, 3, 5].includes(weekday(s.date)))).toBe(true)
    expect(buildSchedule(p.days, [0, 2, 4], '2026-01-05', 4)).toEqual(p.schedule)
  })
})
