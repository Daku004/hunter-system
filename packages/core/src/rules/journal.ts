/** Misiones confirmadas a mano, objetivos, notas y ejercicios propios. */
import { exerciseSchema, profileSchema, type Exercise, type MissionCheck, type Note, type PersonalGoal, type Profile, type Program, type Session } from '@hunter/core/domain/schemas'
import type { Env } from '@hunter/core/env'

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
