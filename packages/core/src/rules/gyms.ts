/** Reglas de gimnasios e inventario. */
import { gearSchema, gymItemSchema, gymSchema, type Exercise, type Gear, type Gym, type GymItem, type TempStatus } from '@hunter/core/domain/schemas'
import { clone, type Env } from '@hunter/core/env'
import { gymFromIds, toItem } from '@hunter/core/arsenal/inventory'
import { GEAR_MAP } from '@hunter/core/data/equipment'
import { fromUnit, readNumber, toUnit, writeNumber, type Unit } from '@hunter/core/lib/units'

export function cleanName(name: string, gyms: Gym[], except?: string): string {
  const n = name.trim().slice(0, 60)
  if (!n) throw new Error('Escribe un nombre para el gimnasio.')
  if (gyms.some((g) => g.id !== except && g.name.toLowerCase() === n.toLowerCase())) throw new Error('Ya tienes un gimnasio con ese nombre.')
  return n
}
/** Alta inicial: si se repite el último paso, sustituye al gimnasio provisional en lugar de duplicarlo. */
export const firstGym = (name: string, ids: string[], unit: Unit, env: Env): Gym => gymFromIds(env, name.trim().slice(0, 60) || 'Gimnasio principal', ids, unit)
export const createGym = (name: string, ids: string[], unit: Unit, gyms: Gym[], env: Env): Gym => gymFromIds(env, cleanName(name, gyms), ids, unit)

export function editGym(gym: Gym | undefined, env: Env, fn: (g: Gym) => void): Gym {
  if (!gym) throw new Error('Ese gimnasio ya no existe.')
  const g = clone(gym)
  fn(g)
  return gymSchema.parse({ ...g, updatedAt: env.now })
}
export function duplicateGym(id: string, gyms: Gym[], env: Env): Gym {
  const g = gyms.find((x) => x.id === id)
  if (!g) throw new Error('Ese gimnasio ya no existe.')
  const names = new Set(gyms.map((x) => x.name)), base = `${g.name.slice(0, 45)} (copia`
  let k = 1; while (names.has(k === 1 ? `${base})` : `${base} ${k})`)) k++
  return { ...clone(g), id: env.id('gym-'), name: k === 1 ? `${base})` : `${base} ${k})`, items: g.items.map((i) => ({ ...clone(i), id: env.id('g-') })), createdAt: env.now, updatedAt: env.now }
}
/** Gimnasio que queda activo al eliminar otro. Los planes y sesiones guardan su propia copia, así que el historial no cambia. */
export function activeAfterDelete(id: string, gyms: Gym[], activeId?: string): string | undefined {
  const rest = gyms.filter((g) => g.id !== id)
  if (!rest.length) throw new Error('Necesitas al menos un gimnasio. Crea otro antes de eliminar este.')
  return activeId === id ? rest[0].id : activeId
}
export const itemsFrom = (ids: string[], own: Gear[], unit: Unit, env: Env): GymItem[] => {
  const mine = new Map(own.map((g) => [g.id, g]))
  return ids.flatMap((id) => { const g = GEAR_MAP.get(id) ?? mine.get(id); return g ? [toItem(env, g, unit)] : [] })
}
export function saveItem(g: Gym, item: GymItem) {
  if (item.minKg != null && item.maxKg != null && item.minKg > item.maxKg) throw new Error('El peso mínimo no puede superar al máximo.')
  const ok = gymItemSchema.parse({ ...item, name: item.name.trim() }), i = g.items.findIndex((x) => x.id === ok.id)
  if (i < 0) throw new Error('Ese equipo ya no está en el inventario.')
  g.items[i] = ok
}
export function duplicateItem(g: Gym, itemId: string, env: Env) {
  const i = g.items.findIndex((x) => x.id === itemId)
  if (i >= 0) g.items.splice(i + 1, 0, { ...clone(g.items[i]), id: env.id('g-'), name: `${g.items[i].name.slice(0, 70)} (copia)` })
}
export const customGear = (g: Gear): Gear => gearSchema.parse({ ...g, name: g.name.trim(), custom: true })
export function assertGearFree(id: string, custom: Exercise[]) {
  if (custom.some((e) => e.needs?.some((n) => n.includes(id)))) throw new Error('Un ejercicio tuyo necesita este equipo. Cambia antes ese ejercicio.')
}
/** Ocupada: 45 minutos o hasta terminar la sesión. El resto: hasta el final del día. Nunca modifica el inventario. */
export function tempUntil(status: TempStatus['status'], env: Env): number {
  if (status === 'ocupada') return env.now + 45 * 60_000
  const end = new Date(env.now); end.setHours(23, 59, 59, 0)
  return end.getTime()
}
export const blankGear = (unit: Unit, env: Env): Gear => ({ id: env.id('eq-'), name: '', alias: '', category: 'maquinas', kind: 'Personalizado', muscles: [], patterns: [], resistance: 'placas', unit, minKg: null, maxKg: null, stepKg: null, custom: true })
export interface LoadForm { min: string; max: string; step: string }
export const measured = (r: Gear['resistance']) => r !== 'ninguna' && r !== 'banda'
export const loadForm = (g: Pick<Gear, 'unit' | 'minKg' | 'maxKg' | 'stepKg'>): LoadForm => { const show = (k: number | null) => writeNumber(k == null ? null : Math.round(toUnit(k, g.unit) * 100) / 100); return { min: show(g.minKg), max: show(g.maxKg), step: show(g.stepKg) } }
/** Lo escrito es lo que marca el equipo: al cambiar de unidad, el número se mantiene. */
export function readLoad(f: LoadForm, unit: Unit, resistance: Gear['resistance']): Pick<Gear, 'minKg' | 'maxKg' | 'stepKg'> {
  if (!measured(resistance)) return { minKg: null, maxKg: null, stepKg: null }
  const [minKg, maxKg, stepKg] = [f.min, f.max, f.step].map((s) => { const v = readNumber(s); return v == null ? null : fromUnit(v, unit) })
  if ([minKg, maxKg].some((v) => v != null && !(v >= 0 && v <= 1000)) || (stepKg != null && !(stepKg > 0 && stepKg <= 100))) throw new Error('Revisa los pesos: usa números positivos, con un incremento mayor que 0.')
  if (minKg != null && maxKg != null && minKg > maxKg) throw new Error('El mínimo no puede superar al máximo.')
  return { minKg, maxKg, stepKg }
}
