/** Misiones confirmadas a mano, objetivos, notas y ejercicios propios. */
import { exerciseSchema, profileSchema, type Exercise, type MissionCheck, type Note, type PersonalGoal, type Profile, type Program, type Session, type SetLog } from '@hunter/core/domain/schemas'
import type { Env } from '@hunter/core/env'
import { fromUnit, readNumber, type Unit } from '@hunter/core/lib/units'

export const makeProfile = (input: Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>, old: Profile | undefined, env: Env): Profile =>
  profileSchema.parse({ ...input, id: 'me', createdAt: old?.createdAt ?? env.now, updatedAt: env.now })
export const missionCheck = (missionId: string, env: Env): MissionCheck => ({ id: `${env.today}:${missionId}`, date: env.today, missionId, at: env.now })
export const makeGoal = (g: Omit<PersonalGoal, 'id' | 'createdAt'>, env: Env): PersonalGoal => ({ ...g, id: env.id('g-'), createdAt: env.now })
export const makeNote = (text: string, env: Env, id?: string, date = env.today): Note => ({ id: id ?? env.id('n-'), date, text: text.slice(0, 4000), at: env.now })
export const customExercise = (ex: Exercise): Exercise => exerciseSchema.parse({ ...ex, custom: true })
export function assertExerciseFree(id: string, programs: Program[], sessions: Session[]) {
  if (programs.some((p) => (p.status === 'activo' || p.status === 'propuesto') && p.days.some((d) => d.items.some((i) => i.exerciseId === id)))) throw new Error('Está en tu plan actual. Cámbialo o elimínalo del plan primero.')
  if (sessions.some((s) => s.entries.some((e) => e.exerciseId === id))) throw new Error('Tiene series registradas y se conserva para no perder tu historial.')
}
/** Objetivo a partir de lo escrito. */
export function readGoal(type: PersonalGoal['type'], text: string, unit: Unit, ex?: Exercise): Omit<PersonalGoal, 'id' | 'createdAt'> {
  const t = text.trim(), v = readNumber(t) ?? 0
  if (type === 'libre') { if (!t) throw new Error('Escribe tu objetivo.'); return { type, title: t.slice(0, 120) } }
  if (type === 'sesiones') { if (!(Number.isInteger(v) && v > 0 && v <= 1000)) throw new Error('Indica un número entero de entrenamientos.'); return { type, title: `Completar ${v} entrenamientos desde hoy`, target: v } }
  if (!ex) throw new Error('Elige un ejercicio.')
  if (!(v > 0 && v <= 1000)) throw new Error('Revisa el peso.')
  return { type, title: `${ex.name}: ${t} ${unit}`, exerciseId: ex.id, target: fromUnit(v, unit) }
}
export const blankExercise = (env: Env): Exercise => ({ id: env.id('x-'), name: '', primary: 'pecho', secondary: [], pattern: 'aislamiento', equipment: [], difficulty: 1, loadType: 'mancuerna', perHand: true, metric: 'reps', unilateral: false, description: '', steps: [], mistakes: [], stress: {}, tags: [], custom: true })
/** Una indicación por línea. */
export const readLines = (s: string) => s.split('\n').map((x) => x.trim().slice(0, 500)).filter(Boolean)
/** Corrige una serie ya guardada. Con 0 repeticiones queda sin completar. */
export function fixSet(x: SetLog, o: { weightKg?: number; reps?: number }): SetLog {
  const y = { ...x, ...o }
  if (!y.reps) y.done = false; else if (o.reps !== undefined) y.done = true
  return y
}
