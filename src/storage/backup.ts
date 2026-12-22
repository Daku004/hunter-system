/** Respaldo completo en JSON con validación estricta antes de tocar ningún dato. */
import { z } from 'zod'
import * as S from '@/domain/schemas'
import { db, withArsenal } from './db'

export const BACKUP_VERSION = 2
const dataSchema = z.object({
  profile: z.array(S.profileSchema).max(1), programs: z.array(S.programSchema), sessions: z.array(S.sessionSchema), reports: z.array(S.reportSchema),
  xp: z.array(S.xpEventSchema), checks: z.array(S.missionCheckSchema), achievements: z.array(S.achievementSchema), notes: z.array(S.noteSchema),
  goals: z.array(S.personalGoalSchema), customExercises: z.array(S.exerciseSchema), settings: z.array(S.settingsSchema).max(1),
  // Ausentes en respaldos de la versión 1
  gyms: z.array(S.gymSchema).default([]), customGear: z.array(S.gearSchema).default([]),
})
export const backupSchema = z.object({ app: z.literal('hunter-system'), version: z.number().int(), exportedAt: z.string(), data: dataSchema })
export type Backup = z.infer<typeof backupSchema>
const TABLES = Object.keys(dataSchema.shape) as (keyof Backup['data'])[]

export async function createBackup(): Promise<Backup> {
  const data = await db.transaction('r', TABLES.map((t) => db.table(t)), async () =>
    Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))))
  return { app: 'hunter-system', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data: data as Backup['data'] }
}

export function parseBackup(text: string): Backup {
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
  return { ...r.data, version: BACKUP_VERSION, data: withArsenal(data) }
}

const keepSafety = async () => db.safety.put({ id: 'ultima', at: Date.now(), json: JSON.stringify(await createBackup()) })

export async function restoreBackup(b: Backup, safety = true) {
  if (safety) await keepSafety()
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.tempStatus], async () => {
    await db.tempStatus.clear()
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkAdd(b.data[t] as never[]) }
  })
}
export async function undoRestore() {
  const s = await db.safety.get('ultima')
  if (!s) throw new Error('No hay una copia anterior que recuperar.')
  await restoreBackup(parseBackup(s.json), false)
  await db.safety.delete('ultima')
}
export async function wipeAll() {
  await keepSafety()
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.tempStatus], async () => { await db.tempStatus.clear(); for (const t of TABLES) await db.table(t).clear() })
}
