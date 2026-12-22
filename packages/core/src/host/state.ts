/**
 * Datos abiertos en una plataforma que no es JavaScript. El motor los tiene en memoria para no
 * releerlos en cada toque; cada acción devuelve qué guardar y la plataforma lo escribe en su base de datos.
 */
import type { Exercise, TempStatus } from '@hunter/core/domain/schemas'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { inventoryOf } from '@hunter/core/arsenal/inventory'
import type { Env } from '@hunter/core/env'
import type { World } from '@hunter/core/rules/world'
import type { Snapshot } from '@hunter/core/stats/stats'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { TABLES, type Backup } from '@hunter/core/transfer/backup'
import type { Discarded } from '@hunter/core/transfer/merge'
import type { Package } from '@hunter/core/transfer/package'
import { newState, type SyncState, type Vector } from '@hunter/core/transfer/sync'

export type Data = Backup['data']
/** Lo que solo existe en este equipo y nunca viaja. */
export interface Local {
  tempStatus: TempStatus[]
  sync: (SyncState & { id: 'me'; name: string })[]
  peers: { id: string; name: string; platform: string; knows: Vector; at: number }[]
  conflicts: (Discarded & { id: string; at: number })[]
  /** Aviso de que existe una copia anterior. La copia en sí se guarda en `safety` y no se carga. */
  undo: { id: string; at: number }[]
}
export type Db = Data & Local
export const LOCAL = ['tempStatus', 'sync', 'peers', 'conflicts', 'undo'] as const
export type Rec = { id: string }
export type Table = keyof Db | 'safety'
export interface Changes {
  /** Vaciar antes las tablas indicadas. */
  clear?: Table[]
  remove?: Partial<Record<Table, string[]>>
  put?: Partial<Db> & { safety?: (Rec & { at: number; data: Data; sync: SyncState })[] }
}
export interface Files { names(): string[]; get(path: string): Uint8Array; put(path: string, bytes: Uint8Array): void }
export interface Platform { uuid(): string; name: string; device: string; version: string; files?: Files; sha256?: (b: Uint8Array) => string }
export interface Ctx { db: Db; env: Env; os: Platform; opened: { pkg?: Package; backup?: Backup } }

export const empty = (): Db => ({ ...(Object.fromEntries([...TABLES, ...LOCAL].map((t) => [t, []])) as unknown as Db) })
/** Datos nuevos con los cambios aplicados. Los anteriores no se tocan. */
export function apply(db: Db, c: Changes): Db {
  const out = { ...db } as Record<string, Rec[]>
  for (const t of c.clear ?? []) if (t in out) out[t] = []
  for (const [t, ids] of Object.entries(c.remove ?? {})) if (t in out) out[t] = out[t].filter((r) => !ids!.includes(r.id))
  for (const [t, list] of Object.entries(c.put ?? {})) {
    if (!(t in out)) continue
    const fresh = new Map(list!.map((r) => [r.id, r]))
    out[t] = [...out[t].map((r) => { const n = fresh.get(r.id); fresh.delete(r.id); return n ?? r }), ...fresh.values()]
  }
  return out as unknown as Db
}
export const dataOf = (db: Db): Data => Object.fromEntries(TABLES.map((t) => [t, db[t]])) as unknown as Data
export const exercisesOf = (d: Data): Exercise[] => (d.customExercises.length ? [...BASE_EXERCISES, ...d.customExercises] : BASE_EXERCISES)
export const settingsOf = (d: Data) => ({ ...DEFAULT_SETTINGS, ...d.settings[0] })
export const snapshot = (d: Data): Snapshot => ({ profile: d.profile[0], exercises: exercisesOf(d), programs: d.programs, sessions: d.sessions, reports: d.reports, xp: d.xp, checks: d.checks, achievements: d.achievements, goals: d.goals })
/** Inventario activo. Con `now`, descuenta además lo marcado como ocupado o averiado de forma temporal. */
export const inventory = (db: Db, now?: number) => inventoryOf(db.gyms.find((g) => g.id === settingsOf(db).activeGymId), now ? { temp: db.tempStatus, now } : undefined)
export function world({ db, env }: Ctx): World {
  if (!db.profile[0]) throw new Error('Primero configura tu perfil.')
  return { profile: db.profile[0], exercises: exercisesOf(db), sessions: db.sessions, inventory: inventory(db), available: inventory(db, env.now), env }
}
export const syncOf = ({ db, env, os }: Ctx): Local['sync'][0] => db.sync[0] ?? { id: 'me', name: os.device, ...newState(env, os.name) }
export const find = <T extends Rec>(list: T[], id: string, gone: string): T => { const x = list.find((r) => r.id === id); if (!x) throw new Error(gone); return x }
