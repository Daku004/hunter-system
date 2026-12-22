/** Filtro de seguridad, equipo y equivalencia de ejercicios, compartido por generador, sustituciones y adaptación. */
import type { Exercise, Joint, Profile } from '@hunter/core/domain/schemas'
import { canDo, type Inventory } from '@hunter/core/arsenal/inventory'

const LEVEL = { principiante: 1, intermedio: 2, avanzado: 3 } as const

/** Motivos personales (limitaciones y gustos), al margen del equipo. */
export function personalConflicts(ex: Exercise, p: Profile): string[] {
  const out: string[] = []
  if (p.avoidExercises.includes(ex.id)) out.push('evitado')
  if (ex.tags.some((t) => p.avoidTags.includes(t))) out.push('movimiento')
  // Estrés 2 se descarta con cualquier molestia; estrés 1, solo con limitación importante.
  if (Object.entries(ex.stress).some(([j, s]) => (p.limitations[j as Joint] ?? 0) + (s ?? 0) >= 3)) out.push('limitacion')
  return out
}
export const conflicts = (ex: Exercise, p: Profile, inv: Inventory): string[] => [...(canDo(ex, inv) ? [] : ['equipo']), ...personalConflicts(ex, p)]
export const isAllowed = (ex: Exercise, p: Profile, inv: Inventory) => conflicts(ex, p, inv).length === 0
export const fitsLevel = (ex: Exercise, p: Profile) =>
  p.preferExercises.includes(ex.id) || ex.difficulty <= (p.experience === 'principiante' ? (p.structuredBefore ? 2 : 1) : LEVEL[p.experience])

export const stressSum = (ex: Exercise) => Object.values(ex.stress).reduce<number>((a, b) => a + (b ?? 0), 0)

/** Función articular de los ejercicios de aislamiento y core: el mismo músculo no implica el mismo trabajo. */
const FUNCTION: Record<string, string> = {
  'elevaciones-laterales': 'abduccion-hombro', 'elevaciones-laterales-banda': 'abduccion-hombro', 'pajaros-mancuernas': 'hombro-posterior', 'face-pull': 'hombro-posterior',
  'patada-polea': 'extension-cadera', 'abduccion-maquina': 'abduccion-cadera',
  plancha: 'estabilidad', 'plancha-lateral': 'estabilidad', 'bicho-muerto': 'estabilidad', 'bird-dog': 'estabilidad', 'press-pallof': 'estabilidad', 'crunch-polea': 'flexion-tronco', 'elevacion-piernas': 'flexion-tronco', superman: 'extension-tronco',
}
const COMPOUND = (ex: Exercise) => !['aislamiento', 'core', 'acondicionamiento'].includes(ex.pattern)
const functionOf = (ex: Exercise) => FUNCTION[ex.id] ?? (ex.pattern === 'acondicionamiento' ? 'cardio' : `${ex.pattern}:${ex.primary}`)

/**
 * 3 = equivalente: mismo patrón, mismo músculo principal y misma función.
 * 2 = parecido: mismo patrón y músculos principales compartidos.
 * 1 = mismo músculo con otro movimiento: NO es equivalente y se avisa. 0 = no sirve.
 */
export type Match = 0 | 1 | 2 | 3
export const matchLabel: Record<Match, string> = { 3: 'Equivalente', 2: 'Mismo movimiento, otro énfasis', 1: 'Mismo músculo, otro movimiento', 0: '' }
export function matchLevel(a: Exercise, b: Exercise): Match {
  if (functionOf(a) === functionOf(b)) return 3
  if (a.pattern === b.pattern && COMPOUND(a) && (a.primary === b.primary || a.secondary.includes(b.primary) || b.secondary.includes(a.primary))) return 2
  return a.primary === b.primary ? 1 : 0
}

/** Alternativas posibles con el inventario indicado, de más a menos equivalentes. */
export function alternatives(ex: Exercise, all: Exercise[], p: Profile, inv: Inventory, exclude: string[] = [], min: Match = 1): Exercise[] {
  return all
    .filter((o) => o.id !== ex.id && !exclude.includes(o.id) && matchLevel(ex, o) >= min && isAllowed(o, p, inv) && fitsLevel(o, p))
    .map((o) => ({ o, s: matchLevel(ex, o) * 10 + (o.metric === ex.metric ? 2 : 0) + (o.unilateral === ex.unilateral ? 1 : 0) + (p.preferExercises.includes(o.id) ? 4 : 0) + (o.loadType === 'banda' || o.loadType === 'corporal' ? 0 : 2) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.o)
}
