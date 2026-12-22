/** Identidad de este navegador y marcas de cambios guardadas. Las reglas están en el motor común. */
import { newState, type SyncState } from '@hunter/core/transfer/sync'
import { env } from '@/lib/env'
import { db } from './db'

export const PLATFORM = 'web'
export const syncTables = [db.sync, db.marks]
export async function readState(): Promise<SyncState> {
  const s = await db.sync.get('me')
  if (!s) return newState(env(), PLATFORM)
  return { me: s.me, hunterId: s.hunterId, counter: s.counter, knows: s.knows, marks: (await db.marks.toArray()).map(({ k: _, ...m }) => m) }
}
export async function saveState(s: SyncState) {
  const { marks, ...rest } = s, old = await db.sync.get('me')
  await db.sync.put({ name: old?.name ?? 'Navegador', ...rest, id: 'me' })
  await db.marks.clear(); await db.marks.bulkAdd(marks.map((m) => ({ ...m, k: `${m.t}|${m.id}|${m.u}` })))
}
