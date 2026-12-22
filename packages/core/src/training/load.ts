/** Estimación inicial y resolución de cargas. Nunca se inventa un peso sin datos: devuelve null = por calibrar. */
import type { Exercise, PlanItem, Profile, WeekPhase } from '@hunter/core/domain/schemas'
import { fmtWeight, needsWeight, type Unit } from '@hunter/core/lib/units'
import { fitLoad, loadSpec, type Inventory } from '@hunter/core/arsenal/inventory'

const LOWER = new Set(['cuadriceps', 'isquios', 'gluteos', 'aductores', 'pantorrillas'])
export const isLower = (ex: Exercise) => LOWER.has(ex.primary)

export function estimateWeight(ex: Exercise, p: Profile, repMax: number, inv?: Inventory): number | null {
  if (!needsWeight(ex) || !p.bodyWeightKg || !ex.startCoef) return null
  const level = { principiante: 0.6, intermedio: 0.85, avanzado: 1.1 }[p.experience]
  const sex = p.sex === 'hombre' ? 1 : p.sex === 'mujer' ? (isLower(ex) ? 0.8 : 0.65) : 0.75
  const age = p.age < 18 || p.age > 55 ? 0.8 : 1
  const reps = repMax >= 15 ? 0.8 : 1
  const spec = loadSpec(ex, p.unit, inv), raw = p.bodyWeightKg * ex.startCoef * level * sex * age * reps
  const w = fitLoad(raw, spec)
  // Por debajo de una barra olímpica o de un salto de carga la estimación no es útil.
  const min = spec.min ?? (ex.loadType === 'barra' ? (spec.unit === 'kg' ? 20 : 45 * 0.45359237) : spec.step)
  // Si el equipo empieza por encima de lo estimado, tampoco se propone: se calibra en la primera sesión.
  return raw + 1e-6 >= min && w + 1e-6 >= min ? w : null
}

export interface Resolved { sets: number; repMin: number; repMax: number; weightKg: number | null; restSec: number; rir: number }

/** Objetivo real de un ejercicio en una semana concreta del ciclo. */
export function resolveItem(item: PlanItem, phase: WeekPhase, ex: Exercise | undefined, unit: Unit, inv?: Inventory): Resolved {
  let w = item.weightKg
  // Una carga propuesta por el sistema debe existir en el equipo actual, aunque hayan cambiado sus saltos o su unidad.
  // Las que has usado o escrito tú se respetan tal cual.
  if (w && ex && inv && (item.weightSource === 'estimado' || item.weightSource === 'sistema')) {
    const s = loadSpec(ex, unit, inv), down = Math.max(fitLoad(w, s), s.min ?? s.step), up = down + s.step
    // En asistidas se redondea hacia más ayuda, que es lo prudente.
    w = ex.loadType === 'asistida' && down < w - 0.05 && (s.max == null || up <= s.max + 0.01) ? up : down
  }
  if (w != null && phase.loadFactor !== 1 && ex && ex.loadType !== 'asistida') { const s = loadSpec(ex, unit, inv); w = Math.min(w, Math.max(fitLoad(w * phase.loadFactor, s), s.min ?? s.step)) }
  return { sets: Math.max(1, item.sets + phase.setDelta), repMin: item.repMin, repMax: item.repMax, weightKg: w, restSec: item.restSec, rir: phase.rir }
}

export function fmtLoad(kg: number | null, unit: Unit, ex?: Exercise): string {
  if (ex?.loadType === 'corporal') return kg ? `Corporal + ${fmtWeight(kg, unit)}` : 'Peso corporal'
  if (ex?.loadType === 'cardio') return 'Ritmo cómodo'
  if (ex?.loadType === 'asistida') return kg == null ? 'Ayuda a elegir' : `Ayuda de ${fmtWeight(kg, unit)}`
  if (ex?.loadType === 'banda' && !kg) return 'Banda a elegir'
  return fmtWeight(kg, unit, ex)
}
export const fmtReps = (t: { repMin: number; repMax: number }, ex?: Exercise) => ex?.loadType === 'cardio' && t.repMin % 60 === 0 && t.repMax % 60 === 0 ? `${t.repMin === t.repMax ? '' : `${t.repMin / 60}-`}${t.repMax / 60} min` :
  `${t.repMin === t.repMax ? t.repMin : `${t.repMin}-${t.repMax}`}${ex?.metric === 'segundos' ? ' s' : ' reps'}${ex?.unilateral ? ' por lado' : ''}`
/** Resultado de una serie: minutos en cardio, segundos en isométricos, repeticiones en el resto. */
export const fmtDone = (n: number, ex?: Exercise) => (ex?.loadType === 'cardio' ? `${String(Math.round(n / 6) / 10).replace('.', ',')} min` : `${n}${ex?.metric === 'segundos' ? ' s' : ''}`)
export const fmtRest = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`)
