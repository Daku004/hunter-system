/** Casos de uso del Arsenal: gimnasios, inventario, catálogo propio y disponibilidad temporal. */
import { gearSchema, gymItemSchema, gymSchema, type Gear, type Gym, type GymItem, type TempStatus } from '@/domain/schemas'
import { GEAR_MAP } from '@/data/equipment'
import { gymFromIds, toItem } from '@/arsenal/inventory'
import { uid } from '@/lib/id'
import { saveSettings } from './actions'
import { db } from './db'

const cleanName = async (name: string, except?: string) => {
  const n = name.trim().slice(0, 60)
  if (!n) throw new Error('Escribe un nombre para el gimnasio.')
  if ((await db.gyms.toArray()).some((g) => g.id !== except && g.name.toLowerCase() === n.toLowerCase())) throw new Error('Ya tienes un gimnasio con ese nombre.')
  return n
}
async function edit(id: string, fn: (g: Gym) => void) {
  await db.transaction('rw', db.gyms, async () => {
    const g = await db.gyms.get(id)
    if (!g) throw new Error('Ese gimnasio ya no existe.')
    fn(g)
    await db.gyms.put(gymSchema.parse({ ...g, updatedAt: Date.now() }))
  })
}

// ── Gimnasios
const unit = async () => (await db.profile.get('me'))?.unit ?? 'kg'
/** Alta inicial: si se repite el último paso, sustituye al gimnasio provisional en lugar de duplicarlo. */
export async function setupGym(name: string, ids: string[], u: 'kg' | 'lb') {
  const g = gymFromIds(name.trim().slice(0, 60) || 'Gimnasio principal', ids, u)
  await db.transaction('rw', db.gyms, async () => { await db.gyms.clear(); await db.gyms.add(g) })
  await saveSettings({ activeGymId: g.id })
}
export async function createGym(name: string, ids: string[] = [], activate = true): Promise<string> {
  const g = gymFromIds(await cleanName(name), ids, await unit())
  await db.gyms.add(g)
  if (activate) await activateGym(g.id)
  return g.id
}
export const activateGym = async (id: string) => {
  if (!(await db.gyms.get(id))) throw new Error('Ese gimnasio ya no existe.')
  await saveSettings({ activeGymId: id })
}
export async function renameGym(id: string, name: string) { const n = await cleanName(name, id); await edit(id, (g) => { g.name = n }) }
export async function duplicateGym(id: string): Promise<string> {
  const g = await db.gyms.get(id)
  if (!g) throw new Error('Ese gimnasio ya no existe.')
  const names = new Set((await db.gyms.toArray()).map((x) => x.name)), base = `${g.name.slice(0, 45)} (copia`
  let k = 1; while (names.has(k === 1 ? `${base})` : `${base} ${k})`)) k++
  const copy: Gym = { ...g, id: uid('gym-'), name: k === 1 ? `${base})` : `${base} ${k})`, items: g.items.map((i) => ({ ...i, id: uid('g-') })), createdAt: Date.now(), updatedAt: Date.now() }
  await db.gyms.add(copy)
  return copy.id
}
/** Los planes y sesiones guardan su propia copia del nombre y del equipo, así que el historial no cambia. */
export async function deleteGym(id: string) {
  const rest = (await db.gyms.toArray()).filter((g) => g.id !== id)
  if (!rest.length) throw new Error('Necesitas al menos un gimnasio. Crea otro antes de eliminar este.')
  if ((await db.settings.get('settings'))?.activeGymId === id) await activateGym(rest[0].id)
  await db.gyms.delete(id)
}

// ── Inventario
export async function addToGym(gymId: string, ids: string[]) {
  const mine = new Map((await db.customGear.toArray()).map((g) => [g.id, g]))
  const u = await unit(), add = ids.flatMap((id) => { const g = GEAR_MAP.get(id) ?? mine.get(id); return g ? [toItem(g, u)] : [] })
  await edit(gymId, (g) => { g.items.push(...add) })
}
export async function saveItem(gymId: string, item: GymItem) {
  if (item.minKg != null && item.maxKg != null && item.minKg > item.maxKg) throw new Error('El peso mínimo no puede superar al máximo.')
  const ok = gymItemSchema.parse({ ...item, name: item.name.trim() })
  await edit(gymId, (g) => { const i = g.items.findIndex((x) => x.id === ok.id); if (i < 0) throw new Error('Ese equipo ya no está en el inventario.'); g.items[i] = ok })
}
export const duplicateItem = (gymId: string, itemId: string) => edit(gymId, (g) => {
  const i = g.items.findIndex((x) => x.id === itemId)
  if (i >= 0) g.items.splice(i + 1, 0, { ...g.items[i], id: uid('g-'), name: `${g.items[i].name.slice(0, 70)} (copia)` })
})
export async function removeItemFromGym(gymId: string, itemId: string) {
  await edit(gymId, (g) => { g.items = g.items.filter((x) => x.id !== itemId) })
  await db.tempStatus.delete(itemId)
}

// ── Catálogo propio
export async function saveCustomGear(g: Gear) { await db.customGear.put(gearSchema.parse({ ...g, name: g.name.trim(), custom: true })) }
export async function deleteCustomGear(id: string) {
  if (await db.customExercises.filter((e) => !!e.needs?.some((n) => n.includes(id))).count()) throw new Error('Un ejercicio tuyo necesita este equipo. Cambia antes ese ejercicio.')
  await db.customGear.delete(id) // las copias ya añadidas a un gimnasio se mantienen
}

// ── Disponibilidad temporal
/** Ocupada: 45 minutos o hasta terminar la sesión. El resto: hasta el final del día. Nunca modifica el inventario. */
export async function setTemp(itemIds: string[], status: TempStatus['status'] | null) {
  if (!status) return db.tempStatus.bulkDelete(itemIds)
  const end = new Date(); end.setHours(23, 59, 59, 0)
  await db.tempStatus.bulkPut(itemIds.map((id) => ({ id, status, until: status === 'ocupada' ? Date.now() + 45 * 60_000 : end.getTime() })))
}
export const clearBusy = () => db.tempStatus.filter((t) => t.status === 'ocupada' || t.until < Date.now()).delete()
