import type { Env } from '@hunter/core/env'
import type { Inventory } from '@hunter/core/arsenal/inventory'
import type { Exercise, Profile, Program, Report, Session } from '@hunter/core/domain/schemas'

export interface CycleContext {
  profile: Profile; program: Program
  /** Todas las sesiones guardadas; el motor separa las del ciclo. */
  sessions: Session[]; exercises: Exercise[]; previousReport?: Report; today: string
  /** Inventario activo: ninguna propuesta puede usar equipo fuera de él. */
  inventory: Inventory
  env: Env
}
/**
 * Contrato del motor de adaptación. Hoy lo implementa `RuleEngine` (local y verificable).
 * Un motor con IA puede implementar esta misma interfaz, o envolver al de reglas para
 * redactar explicaciones, sin tocar interfaz ni almacenamiento.
 */
export interface AdaptationEngine {
  readonly name: string
  analyze(ctx: CycleContext): Report
  propose(ctx: CycleContext, report: Report): Program
}
