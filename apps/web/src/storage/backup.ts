/** Respaldos en este navegador. El formato y su validación están en el motor común. */
import { makeBackup, parseBackup as parse_, TABLES, type Backup } from '@hunter/core/transfer/backup'
import { env } from '@/lib/env'
import { reborn, type SyncState } from '@hunter/core/transfer/sync'
import { db } from './db'
import { PLATFORM, readState, saveState, syncTables } from './marks'

const parse = (text: string) => parse_(text, env())
export { parse as parseBackup }
export type { Backup }
export async function createBackup(): Promise<Backup> {
  const data = await db.transaction('r', TABLES.map((t) => db.table(t)), async () =>
    Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))))
  return makeBackup(data as Backup['data'], env())
}

const keepSafety = async () => db.safety.put({ id: 'ultima', at: Date.now(), json: JSON.stringify(await createBackup()), sync: await readState() })

/** Volver a datos anteriores crea una identidad nueva: repetir contadores ya usados confundiría a otros equipos. */
async function renew(sync?: SyncState) {
  if (sync) return saveState(reborn(sync, env(), PLATFORM))
  await db.marks.clear()
  const old = await db.sync.get('me')
  await db.sync.clear()
  if (old) { await saveState(await readState()); await db.sync.update('me', { name: old.name }) }
}
export async function restoreBackup(b: Backup, { safety = true, sync }: { safety?: boolean; sync?: SyncState } = {}) {
  if (safety) await keepSafety()
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.tempStatus, ...syncTables], async () => {
    await renew(sync)
    await db.tempStatus.clear()
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkAdd(b.data[t] as never[]) }
  })
}
export async function undoRestore() {
  const s = await db.safety.get('ultima')
  if (!s) throw new Error('No hay una copia anterior que recuperar.')
  await restoreBackup(parse(s.json), { safety: false, sync: s.sync })
  await db.conflicts.where('at').aboveOrEqual(s.at).delete()
  await db.safety.delete('ultima')
}
export async function wipeAll() {
  await keepSafety()
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.tempStatus, db.peers, db.conflicts, ...syncTables], async () => { await renew(); await db.peers.clear(); await db.conflicts.clear(); await db.tempStatus.clear(); for (const t of TABLES) await db.table(t).clear() })
}
