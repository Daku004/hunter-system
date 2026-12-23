/** Consulta del inventario activo. Funciones puras: las usan generador, adaptación, sesión y PDF. */
import type { Equipment, Exercise, Gear, Gym, GymItem, Program, Resistance, TempStatus } from '@hunter/core/domain/schemas'
import { fmtWeight, floorToStep, fromUnit, loadStepKg, type Unit } from '@hunter/core/lib/units'
import { resistanceLabel } from '@hunter/core/domain/labels'
import { GEAR_MAP, needsOf, TAG_NEEDS } from '@hunter/core/data/equipment'
import { clone, type Env } from '@hunter/core/env'

/** Solo contiene equipo utilizable: lo fuera de servicio, no disponible u ocupado ya está descartado. */
export interface Inventory { gymId?: string; gymName: string; items: GymItem[] }
export const NO_GEAR: Inventory = { gymName: 'Sin gimnasio', items: [] }

export function inventoryOf(gym: Gym | undefined, busy?: { temp: TempStatus[]; now: number }): Inventory {
  if (!gym) return NO_GEAR
  const out = new Set(busy?.temp.filter((t) => t.until > busy.now).map((t) => t.id))
  return { gymId: gym.id, gymName: gym.name, items: gym.items.filter((i) => i.status === 'disponible' && !out.has(i.id)) }
}
const serves = (i: GymItem, id: string) => i.catalogId === id || i.worksAs === id

/** Equipos concretos con los que se puede hacer el ejercicio, o null si falta alguno. */
export function gearFor(ex: Exercise, inv: Inventory): GymItem[] | null {
  const out: GymItem[] = []
  for (const group of needsOf(ex)) {
    const hit = group.map((id) => inv.items.find((i) => serves(i, id))).find(Boolean)
    if (!hit) return null
    if (!out.includes(hit)) out.push(hit)
  }
  return out
}
export const canDo = (ex: Exercise, inv: Inventory) => gearFor(ex, inv) !== null
/** Nombre de lo que falta, para explicarlo sin inventar disponibilidad. */
export const missingGear = (ex: Exercise, inv: Inventory, names?: Map<string, Gear>): string[] =>
  needNames(needsOf(ex).filter((g) => !g.some((id) => inv.items.some((i) => serves(i, id)))), names)
export const needNames = (needs: string[][], names: Map<string, Gear> = GEAR_MAP): string[] => {
  const n = (id: string) => names.get(id)?.name ?? 'Equipo propio'
  return needs.map((g) => (g.length > 3 ? `${n(g[0])} o similar` : g.map(n).join(' o ')))
}
/** Un ejercicio usa este equipo si aparece en alguno de sus requisitos. */
export const exercisesWith = (g: { id: string; worksAs?: string }, all: Exercise[]) =>
  all.filter((e) => needsOf(e).some((n) => n.includes(g.id) || (!!g.worksAs && n.includes(g.worksAs))))

/** Valores tal como los marca el equipo: su unidad, salto y límites. */
export interface LoadSpec { unit: Unit; step: number; min: number | null; max: number | null }
const MATCH: Partial<Record<Exercise['loadType'], Resistance[]>> = {
  barra: ['barra'], mancuerna: ['mancuerna'], maquina: ['placas', 'discos', 'polea'], polea: ['polea', 'placas', 'discos'], kettlebell: ['kettlebell'], asistida: ['placas', 'discos', 'polea'],
}
/** Si el equipo no está configurado, se usa el salto habitual de su tipo de carga. */
export function loadSpec(ex: Exercise, unit: Unit, inv?: Inventory): LoadSpec {
  const item = inv && gearFor(ex, inv)?.find((i) => MATCH[ex.loadType]?.includes(i.resistance))
  const u = item?.unit ?? unit
  return { unit: u, step: item?.stepKg || loadStepKg(ex, u), min: item?.minKg ?? null, max: item?.maxKg ?? null }
}
/** Mayor valor que ofrece el equipo sin pasarse. Los saltos se cuentan desde el mínimo que marca. */
export function fitLoad(kg: number, s: LoadSpec): number {
  const from = s.min ?? 0
  const v = from + floorToStep(Math.max(0, kg - from), s.step)
  return s.max != null && v > s.max ? s.max : v
}

/** Saltos habituales de los equipos marcados en libras. */
const LB_STEP: Record<number, number> = { 2: 5, 2.5: 5, 4: 10, 5: 10 }
/** Copia una ficha del catálogo al inventario: a partir de ahí se configuran por separado. */
export function toItem(env: Env, g: Gear, unit: Unit = 'kg'): GymItem {
  const { alias: _a, custom, id, ...rest } = clone(g)
  const lb = unit === 'lb' && !custom ? { unit, stepKg: rest.stepKg && fromUnit(LB_STEP[rest.stepKg] ?? rest.stepKg, 'lb'), minKg: rest.minKg && fromUnit(45, 'lb') } : {}
  return { ...rest, ...lb, id: env.id('g-'), catalogId: id, status: 'disponible', notes: '' }
}
const LEGACY: Partial<Record<Equipment, string[]>> = {
  barra: ['barra-olimpica', 'discos'], rack: ['squat-rack'], mancuernas: ['mancuernas'], banco: ['banco-ajustable'], dominadas: ['estacion-dominadas'], paralelas: ['paralelas'], kettlebell: ['kettlebells'], banda: ['bandas'],
  // Solo lo que la versión 1 ya daba por hecho al marcar «Máquinas» o «Poleas».
  maquinas: ['chest-press', 'seated-row', 'shoulder-press', 'leg-press', 'leg-extension', 'lying-leg-curl', 'calf-raise'],
  poleas: ['cable-crossover', 'adjustable-cable', 'low-pulley', 'lat-pulldown', 'cuerda-triceps', 'barra-recta', 'agarre-v', 'agarre-individual', 'tobillera'],
  smith: ['smith-machine'], cardio: ['caminadora'],
}
export const gymFromIds = (env: Env, name: string, ids: string[], unit: Unit = 'kg'): Gym =>
  ({ id: env.id('gym-'), name, items: [...new Set(ids)].flatMap((id) => { const g = GEAR_MAP.get(id); return g ? [toItem(env, g, unit)] : [] }), createdAt: env.now, updatedAt: env.now })
export const gymFromTags = (env: Env, tags: Equipment[], unit: Unit = 'kg', name = 'Gimnasio principal') => gymFromIds(env, name, tags.flatMap((t) => LEGACY[t] ?? []), unit)

/** Etiquetas generales a partir de requisitos concretos, para los filtros del catálogo. */
export const tagsFor = (needs: string[][]): Equipment[] => (Object.keys(TAG_NEEDS) as Equipment[]).filter((t) => needs.some((g) => g.some((id) => TAG_NEEDS[t].some((n) => n.includes(id)))))
/** Ejercicios del plan que no se pueden hacer con este inventario. */
export function planGaps(program: Program, map: Map<string, Exercise>, inv: Inventory): Exercise[] {
  return [...new Set(program.days.flatMap((d) => d.items.map((i) => i.exerciseId)))].flatMap((id) => { const e = map.get(id); return e && !canDo(e, inv) ? [e] : [] })
}
/** Carga de un equipo en una línea, en su unidad. */
export function configText(i: Pick<GymItem, 'resistance' | 'unit' | 'minKg' | 'maxKg' | 'stepKg'>) {
  if (i.resistance === 'ninguna') return 'Sin carga medible'
  if (i.resistance === 'banda') return resistanceLabel.banda
  const w = (k: number) => fmtWeight(k, i.unit), range = i.minKg != null && i.maxKg != null ? `de ${w(i.minKg)} a ${w(i.maxKg)}` : i.maxKg != null ? `hasta ${w(i.maxKg)}` : i.minKg != null ? `desde ${w(i.minKg)}` : ''
  return [resistanceLabel[i.resistance], i.stepKg ? `saltos de ${w(i.stepKg)}` : '', range].filter(Boolean).join(' · ')
}
