import type { Exercise, Profile, Program, Session, SetLog } from '@hunter/core/domain/schemas'
import { EQUIPMENT } from '@hunter/core/domain/schemas'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { gymFromTags, inventoryOf } from '@hunter/core/arsenal/inventory'
import type { Env } from '@hunter/core/env'
import { generateProgram } from '@hunter/core/training/generator'
import { resolveItem } from '@hunter/core/training/load'

let n = 0
/** Entorno fijo: misma hora y numeración en cada ejecución. */
export const ENV: Env = { now: Date.UTC(2026, 0, 5, 9), today: '2026-01-05', id: (p) => `${p}00000000-0000-4000-8000-${String(n++).padStart(12, '0')}` }
export const EX = BASE_EXERCISES
export const MAP = new Map(EX.map((e) => [e.id, e]))
export const profile = (o: Partial<Profile> = {}): Profile => ({
  id: 'me', alias: 'Prueba', age: 30, sex: 'hombre', bodyWeightKg: 80, unit: 'kg', experience: 'principiante', trainingMonths: 3, structuredBefore: false,
  goals: ['hipertrofia'], priorityMuscles: [], trainingDays: [0, 2, 4], sessionMinutes: 60, equipment: [...EQUIPMENT], limitations: {}, limitationNotes: '',
  avoidTags: [], avoidExercises: [], preferExercises: [], createdAt: 1, updatedAt: 1, ...o,
})
export const invOf = (p: Profile) => inventoryOf(gymFromTags(ENV, p.equipment))
export const active = (p: Profile, startDate = '2026-01-05'): Program => ({ ...generateProgram({ profile: p, exercises: EX, env: ENV, inventory: invOf(p), startDate, cycle: 1 }), status: 'activo' })

export type Perf = (ex: Exercise, week: number, set: number) => Partial<SetLog>
/** Simula un ciclo completo con el rendimiento indicado. */
export function simulate(program: Program, perf: Perf, o: { weeks?: number; recovery?: number; status?: Session['status'] } = {}): Session[] {
  return program.schedule.filter((s) => s.week <= (o.weeks ?? 4)).map((slot) => {
    const day = program.days.find((d) => d.id === slot.dayId)!, phase = program.phases[slot.week - 1]
    const at = new Date(`${slot.date}T10:00:00`).getTime()
    return {
      id: `s-${slot.id}`, programId: program.id, scheduledId: slot.id, dayId: day.id, dayName: day.name, week: slot.week, phase: phase.phase, date: slot.date,
      status: o.status ?? 'completada', startedAt: at, finishedAt: at + 3000000, notes: '', recovery: o.recovery, updatedAt: at,
      entries: day.items.map((i) => {
        const ex = MAP.get(i.exerciseId)!, t = resolveItem(i, phase, ex, 'kg')
        return { id: `${slot.id}-${i.id}`, exerciseId: i.exerciseId, itemId: i.id, target: t, notes: '', discomfort: 'ninguna' as const,
          sets: Array.from({ length: t.sets }, (_, k) => ({ weightKg: t.weightKg ?? 20, reps: t.repMax, done: true, ...perf(ex, slot.week, k) })) }
      }),
    }
  })
}
