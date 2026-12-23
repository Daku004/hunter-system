import type { Exercise, Profile } from '@hunter/core/domain/schemas'

export type Unit = Profile['unit']
const LB = 0.45359237
export const toUnit = (kg: number, u: Unit) => (u === 'kg' ? kg : kg / LB)
export const fromUnit = (v: number, u: Unit) => (u === 'kg' ? v : v * LB)
/** Valor numérico para mostrar: 0,25 kg o 0,5 lb de resolución. */
export const displayValue = (kg: number, u: Unit) =>
  u === 'kg' ? Math.round(kg * 4) / 4 : Math.round((kg / LB) * 2) / 2
export const fmtWeight = (kg: number | null | undefined, u: Unit, ex?: Pick<Exercise, 'perHand'>) =>
  kg == null ? 'Por calibrar' : `${String(displayValue(kg, u)).replace('.', ',')} ${u}${ex?.perHand ? ' por mano' : ''}`

/** Número tal como se escribe en una casilla. Vacío es null; lo que no es un número, NaN. */
export const readNumber = (s: string) => (s.trim() === '' ? null : Number(s.trim().replace(',', '.')))
export const writeNumber = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

/** Salto mínimo de carga realista según el equipo, en kg. */
export function loadStepKg(ex: Pick<Exercise, 'loadType'>, u: Unit): number {
  const kgSteps = { barra: 2.5, mancuerna: 2, maquina: 5, polea: 2.5, kettlebell: 4, banda: 0, corporal: 2.5, asistida: 5, cardio: 0 }
  const lbSteps = { barra: 5, mancuerna: 5, maquina: 10, polea: 5, kettlebell: 10, banda: 0, corporal: 5, asistida: 10, cardio: 0 }
  return u === 'kg' ? kgSteps[ex.loadType] : lbSteps[ex.loadType] * LB
}
/** Redondea hacia abajo al salto disponible (criterio conservador). */
export function floorToStep(kg: number, step: number) {
  if (step <= 0) return kg
  return Math.floor(kg / step + 1e-6) * step
}
/** Sin kilos obligatorios: bandas, peso corporal, cardio y máquinas asistidas (ahí el número es ayuda, no carga). */
export const needsWeight = (ex: Pick<Exercise, 'loadType'>) => !['corporal', 'banda', 'asistida', 'cardio'].includes(ex.loadType)
/** Factor para volumen: dos mancuernas a la vez cuentan doble. */
export const volumeFactor = (ex?: Pick<Exercise, 'perHand'>) => (ex?.perHand ? 2 : 1)
