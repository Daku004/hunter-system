import { describe, expect, it } from 'vitest'
import { levelFromXp, rankFor, xpToNext } from '@hunter/core/rpg/levels'
import { computeRewards } from '@hunter/core/rpg/rewards'
import { dailyMissions } from '@hunter/core/rpg/missions'
import { overview, weekStreak, type Snapshot } from '@hunter/core/stats/stats'
import { ENV, EX, active, profile, simulate } from '@hunter/core/testing/fixtures'

const p = profile(), program = active(p)
const snap = (o: Partial<Snapshot> = {}): Snapshot => ({ profile: p, exercises: EX, programs: [program], sessions: [], reports: [], xp: [], checks: [], achievements: [], goals: [], ...o })

describe('rpg', () => {
  it('niveles crecientes y rangos con varios requisitos', () => {
    expect(levelFromXp(0).level).toBe(1); expect(levelFromXp(99).level).toBe(1); expect(levelFromXp(100).level).toBe(2)
    expect(xpToNext(10)).toBeGreaterThan(xpToNext(9))
    expect(rankFor({ level: 60, workouts: 3, cycles: 0, avgCompliance: 1 })).toBe('E')
    expect(rankFor({ level: 12, workouts: 20, cycles: 1, avgCompliance: 0.8 })).toBe('C')
  })
  it('recompensas idempotentes y una sesión por día', () => {
    const [s] = simulate(program, () => ({}), { weeks: 1 })
    const d = snap({ sessions: [s, { ...s, id: 'x2', scheduledId: undefined }] })
    const r = computeRewards(d, { today: s.date, now: ENV.now })
    expect(r.events.filter((e) => e.kind === 'sesion')).toHaveLength(1)
    expect(r.achievements.map((a) => a.id)).toContain('primer-entrenamiento')
    const again = computeRewards({ ...d, xp: r.events, achievements: r.achievements }, { today: s.date, now: ENV.now })
    expect(again.events).toEqual([]); expect(again.notices).toEqual([])
  })
  it('un usuario sin datos no recibe nada', () => {
    expect(computeRewards(snap(), { today: '2026-01-05', now: ENV.now }).events).toEqual([])
    expect(overview(snap(), '2026-01-05')).toMatchObject({ workouts: 0, minutes: 0, sets: 0, rank: 'E' })
  })
  it('en descanso solo hay misiones de descanso', () => {
    expect(dailyMissions(snap(), '2026-01-06').map((m) => m.id)).toEqual(['objetivos', 'recuperacion'])
    expect(dailyMissions(snap(), '2026-01-05').map((m) => m.id)).toContain('entrenar')
  })
  it('la racha no se rompe por pausas de salud ni por la semana en curso', () => {
    const all = simulate(program, () => ({}))
    const prog = { ...program, schedule: program.schedule.map((s) => (s.week === 2 ? { ...s, skipped: 'salud' as const } : s)) }
    expect(weekStreak([prog], all.filter((s) => s.week === 1 || s.week === 3), '2026-01-26')).toBe(2)
    expect(weekStreak([program], all.filter((s) => s.week === 1), '2026-01-26')).toBe(0)
  })
})
