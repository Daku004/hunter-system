/** Arsenal en este navegador: lee, aplica las reglas del motor común y guarda. */
import type { Gear, Gym, GymItem, TempStatus } from '@hunter/core/domain/schemas'
import * as R from '@hunter/core/rules/gyms'
import { env } from '@/lib/env'
import { saveSettings } from './actions'
import { db } from './db'

const edit = (id: string, fn: (g: Gym) => void) => db.transaction('rw', db.gyms, async () => { await db.gyms.put(R.editGym(await db.gyms.get(id), env(), fn)) })
const unit = async () => (await db.profile.get('me'))?.unit ?? 'kg'

// ── Gimnasios
export async function setupGym(name: string, ids: string[], u: 'kg' | 'lb') {
  const g = R.firstGym(name, ids, u, env())
  await db.transaction('rw', db.gyms, async () => { await db.gyms.clear(); await db.gyms.add(g) })
  await saveSettings({ activeGymId: g.id })
}
export async function createGym(name: string, ids: string[] = [], activate = true): Promise<string> {
  const g = R.createGym(name, ids, await unit(), await db.gyms.toArray(), env())
  await db.gyms.add(g)
  if (activate) await activateGym(g.id)
  return g.id
}
export const activateGym = async (id: string) => {
  if (!(await db.gyms.get(id))) throw new Error('Ese gimnasio ya no existe.')
  await saveSettings({ activeGymId: id })
}
export async function renameGym(id: string, name: string) { const n = R.cleanName(name, await db.gyms.toArray(), id); await edit(id, (g) => { g.name = n }) }
export async function duplicateGym(id: string): Promise<string> {
  const copy = R.duplicateGym(id, await db.gyms.toArray(), env())
  await db.gyms.add(copy)
  return copy.id
}
export async function deleteGym(id: string) {
  const active = (await db.settings.get('settings'))?.activeGymId, next = R.activeAfterDelete(id, await db.gyms.toArray(), active)
  if (next && next !== active) await activateGym(next)
  await db.gyms.delete(id)
}

// ── Inventario
export async function addToGym(gymId: string, ids: string[]) {
  const add = R.itemsFrom(ids, await db.customGear.toArray(), await unit(), env())
  await edit(gymId, (g) => { g.items.push(...add) })
}
export const saveItem = (gymId: string, item: GymItem) => edit(gymId, (g) => R.saveItem(g, item))
export const duplicateItem = (gymId: string, itemId: string) => edit(gymId, (g) => R.duplicateItem(g, itemId, env()))
export async function removeItemFromGym(gymId: string, itemId: string) {
  await edit(gymId, (g) => { g.items = g.items.filter((x) => x.id !== itemId) })
  await db.tempStatus.delete(itemId)
}

// ── Catálogo propio
export async function saveCustomGear(g: Gear) { await db.customGear.put(R.customGear(g)) }
export async function deleteCustomGear(id: string) {
  R.assertGearFree(id, await db.customExercises.toArray())
  await db.customGear.delete(id) // las copias ya añadidas a un gimnasio se mantienen
}

// ── Disponibilidad temporal
export async function setTemp(itemIds: string[], status: TempStatus['status'] | null) {
  if (!status) return db.tempStatus.bulkDelete(itemIds)
  const until = R.tempUntil(status, env())
  await db.tempStatus.bulkPut(itemIds.map((id) => ({ id, status, until })))
}
export const clearBusy = () => db.tempStatus.filter((t) => t.status === 'ocupada' || t.until < Date.now()).delete()
