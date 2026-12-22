/** Estado que necesitan las reglas. Cada plataforma lo lee de su base de datos; las reglas nunca escriben. */
import type { Exercise, PlanItem, Profile, Session } from '@hunter/core/domain/schemas'
import type { Inventory } from '@hunter/core/arsenal/inventory'
import type { Env } from '@hunter/core/env'
import { lastWorkingWeight } from '@hunter/core/adaptation/performance'
import { dose } from '@hunter/core/training/generator'
import { estimateWeight } from '@hunter/core/training/load'

export interface World {
  profile: Profile; exercises: Exercise[]; sessions: Session[]
  /** Inventario del gimnasio activo. */
  inventory: Inventory
  /** El mismo, sin lo marcado como ocupado o averiado ahora. */
  available: Inventory
  env: Env
}
export const mapOf = (list: Exercise[]) => new Map(list.map((e) => [e.id, e]))

/** Dosis y carga iniciales de un ejercicio que se añade o sustituye. */
export function newItem(ex: Exercise, role: PlanItem['role'], w: World): PlanItem {
  const d = dose(ex, w.profile.goals[0], role, w.profile)
  const known = lastWorkingWeight(ex, w.sessions, w.inventory.gymId)
  const kg = known ?? estimateWeight(ex, w.profile, d.repMax, w.inventory)
  return { id: w.env.id('i-'), exerciseId: ex.id, role, ...d, weightKg: kg, weightSource: known ? 'historial' : kg ? 'estimado' : 'por-calibrar', note: '' }
}
