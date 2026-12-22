/** Comprobaciones del alta, iguales en todas las plataformas. Un texto vacío significa que está bien. */
import type { Profile } from '@hunter/core/domain/schemas'

export const profileErrors = (d: { alias: string; age?: number; heightCm?: number; bodyWeightKg?: number; goals: Profile['goals']; trainingDays: number[] }) => ({
  alias: d.alias.trim() ? '' : 'Escribe un nombre o alias.',
  age: d.age != null && Number.isInteger(d.age) && d.age >= 13 && d.age <= 100 ? '' : 'Indica una edad entre 13 y 100 años.',
  height: d.heightCm == null || (d.heightCm >= 100 && d.heightCm <= 250) ? '' : 'Indica la estatura en centímetros, entre 100 y 250.',
  weight: d.bodyWeightKg == null || (d.bodyWeightKg >= 30 && d.bodyWeightKg <= 350) ? '' : 'Revisa el peso y la unidad.',
  goals: d.goals.length ? '' : 'Elige al menos un objetivo.',
  days: d.trainingDays.length ? (d.trainingDays.length > 6 ? 'Deja al menos un día libre para recuperarte.' : '') : 'Elige al menos un día.',
})
