/** Textos para comparar dos versiones de un mismo dato. Comunes a todas las plataformas. */
import type { Entry, Exercise, PlanItem } from '@hunter/core/domain/schemas'
import { DAY_NAMES, equipmentLabel, experienceLabel, gearCategoryLabel, gearStatusLabel, goalLabel, muscleLabel, patternLabel, resistanceLabel } from '@hunter/core/domain/labels'
import { fmtDay } from '@hunter/core/lib/dates'
import { fmtWeight, type Unit } from '@hunter/core/lib/units'
import { fmtDone, fmtReps, fmtRest } from '@hunter/core/training/load'
import { canon } from './units'

const FIELD: Record<string, string> = {
  alias: 'Alias', age: 'Edad', sex: 'Sexo', heightCm: 'Estatura (cm)', bodyWeightKg: 'Peso corporal', unit: 'Unidad', experience: 'Experiencia', trainingMonths: 'Meses entrenando', structuredBefore: 'Ha seguido un plan antes',
  goals: 'Objetivos', priorityMuscles: 'Músculos prioritarios', trainingDays: 'Días', sessionMinutes: 'Minutos por sesión', name: 'Nombre', status: 'Estado', minKg: 'Peso mínimo', maxKg: 'Peso máximo', stepKg: 'Incremento', notes: 'Notas',
  category: 'Categoría', kind: 'Tipo', resistance: 'Resistencia', muscles: 'Músculos', patterns: 'Movimientos', photo: 'Foto', recovery: 'Recuperación', title: 'Título', target: 'Meta', type: 'Tipo', exerciseId: 'Ejercicio', worksAs: 'Equivale a',
  primary: 'Músculo principal', secondary: 'Músculos secundarios', pattern: 'Movimiento', equipment: 'Equipo', needs: 'Equipo necesario', difficulty: 'Dificultad', loadType: 'Tipo de carga', perHand: 'Peso por mano', metric: 'Medida', unilateral: 'Un lado cada vez',
  description: 'Descripción', steps: 'Pasos', mistakes: 'Errores comunes', stress: 'Articulaciones', tags: 'Características', catalogId: 'Ficha', startCoef: 'Carga inicial',
}
const WORDS: Record<string, string> = { ...experienceLabel, ...goalLabel, ...muscleLabel, ...patternLabel, ...resistanceLabel, ...gearCategoryLabel, ...gearStatusLabel, ...equipmentLabel }
const KILOS = ['bodyWeightKg', 'minKg', 'maxKg', 'stepKg']

export interface Names { ex: Map<string, Exercise>; unit: Unit }
function value(k: string, v: unknown, n: Names): string {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return 'sin indicar'
  if (k === 'photo') return 'imagen propia'
  if (k === 'exerciseId') return n.ex.get(String(v))?.name ?? 'ejercicio propio'
  if (KILOS.includes(k)) return fmtWeight(v as number, n.unit)
  if (k === 'trainingDays') return (v as number[]).map((d) => DAY_NAMES[d].toLowerCase()).join(', ')
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) ? x.join(' o ') : WORDS[String(x)] ?? String(x))).join(', ').slice(0, 300)
  if (typeof v === 'object') return Object.keys(v).join(', ')
  return (WORDS[String(v)] ?? String(v)).slice(0, 300)
}
/** Solo los campos distintos, en las dos versiones. */
export function fields(a: Record<string, unknown>, b: Record<string, unknown>, n: Names): [string, string] {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => canon(a[k]) !== canon(b[k]))
  const side = (o: Record<string, unknown>) => keys.map((k) => `${FIELD[k] ?? k}: ${value(k, o[k], n)}`).join('\n')
  return [side(a), side(b)]
}
export function planItem(i: PlanItem, n: Names) {
  const ex = n.ex.get(i.exerciseId)
  return `${ex?.name ?? 'Ejercicio propio'}\n${i.sets} × ${fmtReps(i, ex)}, ${i.weightKg == null ? 'sin peso fijado' : fmtWeight(i.weightKg, n.unit)}\nDescanso: ${fmtRest(i.restSec)}${i.note ? `\n${i.note}` : ''}`
}
export function entry(e: Entry, n: Names) {
  const ex = n.ex.get(e.exerciseId)
  const sets = e.sets.map((s, i) => `Serie ${i + 1}: ${s.done ? `${s.weightKg ? `${fmtWeight(s.weightKg, e.unit ?? n.unit)} × ` : ''}${fmtDone(s.reps ?? 0, ex)}${s.rir != null ? `, RIR ${s.rir}` : ''}${s.rpe != null ? `, RPE ${s.rpe}` : ''}` : 'sin hacer'}`)
  return [...sets, ...(e.discomfort === 'ninguna' ? [] : [e.discomfort === 'dolor' ? 'Dolor registrado' : 'Molestia leve']), ...(e.notes ? [e.notes] : [])].join('\n')
}
export const slot = (s: { date: string; skipped?: string }) => `${fmtDay(s.date)}${s.skipped ? ', omitida' : ''}`
