/** Respaldo completo en JSON: formato, validación estricta y migración de versiones anteriores. */
import { z } from 'zod'
import * as S from '@hunter/core/domain/schemas'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import type { Env } from '@hunter/core/env'
import { gymFromTags } from '@hunter/core/arsenal/inventory'

interface ArsenalData { profile: S.Profile[]; gyms: S.Gym[]; settings: S.Settings[]; programs: S.Program[]; sessions: S.Session[] }
/** Completa datos anteriores al Arsenal y repara un gimnasio activo inexistente. No borra nada. */
export function withArsenal<T extends ArsenalData>(d: T, env: Env): T {
  if (!d.profile.length) return d
  const old = !d.gyms.length, gyms = old ? [gymFromTags(env, d.profile[0].equipment, d.profile[0].unit)] : d.gyms, g = gyms[0]
  const s = d.settings[0] ?? DEFAULT_SETTINGS
  const link = <R extends { gymId?: string; gymName?: string }>(x: R): R => (old && !x.gymId ? { ...x, gymId: g.id, gymName: g.name } : x)
  return { ...d, gyms, settings: [gyms.some((x) => x.id === s.activeGymId) ? s : { ...s, activeGymId: g.id }], programs: d.programs.map(link), sessions: d.sessions.map(link) }
}

export const BACKUP_VERSION = 3
export const dataSchema = z.object({
  profile: z.array(S.profileSchema).max(1), programs: z.array(S.programSchema), sessions: z.array(S.sessionSchema), reports: z.array(S.reportSchema),
  xp: z.array(S.xpEventSchema), checks: z.array(S.missionCheckSchema), achievements: z.array(S.achievementSchema), notes: z.array(S.noteSchema),
  goals: z.array(S.personalGoalSchema), customExercises: z.array(S.exerciseSchema), settings: z.array(S.settingsSchema).max(1),
  // Ausentes en respaldos de la versión 1
  gyms: z.array(S.gymSchema).default([]), customGear: z.array(S.gearSchema).default([]),
})
export const backupSchema = z.object({ app: z.literal('hunter-system'), version: z.number().int(), exportedAt: z.string(), data: dataSchema })
export type Backup = z.infer<typeof backupSchema>
export const TABLES = Object.keys(dataSchema.shape) as (keyof Backup['data'])[]

export const makeBackup = (data: Backup['data'], env: Env): Backup => ({ app: 'hunter-system', version: BACKUP_VERSION, exportedAt: new Date(env.now).toISOString(), data })

export function parseBackup(text: string, env: Env): Backup {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('El archivo no es un JSON válido.') }
  if (typeof raw !== 'object' || !raw || (raw as { app?: unknown }).app !== 'hunter-system') throw new Error('El archivo no es un respaldo de HUNTER SYSTEM.')
  if (Number((raw as { version?: unknown }).version) > BACKUP_VERSION) throw new Error('El respaldo se creó con una versión más reciente. Actualiza la aplicación.')
  const r = backupSchema.safeParse(raw)
  if (!r.success) {
    const i = r.error.issues[0]
    throw new Error(`El respaldo está dañado o incompleto (${i.path.join('.') || 'raíz'}). No se ha cambiado nada.`)
  }
  const { data } = r.data
  for (const t of TABLES) {
    const ids = data[t].map((x) => x.id)
    if (new Set(ids).size !== ids.length) throw new Error(`El respaldo tiene registros duplicados (${t}). No se ha cambiado nada.`)
  }
  if (data.programs.filter((p) => p.status === 'activo').length > 1) throw new Error('El respaldo tiene más de un plan activo. No se ha cambiado nada.')
  if (!data.profile.length && (data.programs.length || data.sessions.length)) throw new Error('El respaldo tiene planes o sesiones pero ningún perfil. No se ha cambiado nada.')
  return { ...r.data, version: BACKUP_VERSION, data: withArsenal(data, env) }
}
