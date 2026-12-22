/** Respaldos en este navegador. El formato y su validación están en el motor común. */
import { makeBackup, parseBackup as parse_, TABLES, type Backup } from '@hunter/core/transfer/backup'
import { env } from '@/lib/env'
import { db } from './db'

const parse = (text: string) => parse_(text, env())
export { parse as parseBackup }
export type { Backup }
export async function createBackup(): Promise<Backup> {
  const data = await db.transaction('r', TABLES.map((t) => db.table(t)), async () =>
    Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))))
  return makeBackup(data as Backup['data'], env())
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
  await restoreBackup(parse(s.json), false)
  await db.safety.delete('ultima')
}
export async function wipeAll() {
  await keepSafety()
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.tempStatus], async () => { await db.tempStatus.clear(); for (const t of TABLES) await db.table(t).clear() })
}
