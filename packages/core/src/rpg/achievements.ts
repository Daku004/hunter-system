import type { Snapshot } from '@hunter/core/stats/stats'
import { overview } from '@hunter/core/stats/stats'
import { finished } from '@hunter/core/adaptation/performance'
import { programSessions } from '@hunter/core/training/schedule'

type Facts = ReturnType<typeof overview> & { fullWeek: boolean }
export interface AchievementDef { id: string; title: string; detail: string; xp: number; progress: (f: Facts) => [number, number] }
const n = (now: number, need: number): [number, number] => [Math.min(now, need), need]

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'primer-entrenamiento', title: 'El despertar', detail: 'Registra tu primer entrenamiento.', xp: 50, progress: (f) => n(f.workouts, 1) },
  { id: 'primera-semana', title: 'Semana conquistada', detail: 'Completa todas las sesiones de una semana.', xp: 80, progress: (f) => n(f.fullWeek ? 1 : 0, 1) },
  { id: 'primer-mes', title: 'Primer ciclo cerrado', detail: 'Termina y evalúa un ciclo mensual con al menos la mitad de las sesiones.', xp: 200, progress: (f) => n(f.cycles > 0 && f.avgCompliance >= 0.5 ? 1 : 0, 1) },
  { id: 'primera-mejora', title: 'Más allá del límite anterior', detail: 'Supera tu mejor peso en un ejercicio.', xp: 60, progress: (f) => n(f.records.filter((r) => r.kind === 'peso').length, 1) },
  { id: 'primer-record', title: 'Primer récord', detail: 'Consigue un récord personal de peso o repeticiones.', xp: 50, progress: (f) => n(f.records.length, 1) },
  { id: 'entrenamientos-10', title: 'Diez incursiones', detail: 'Registra 10 entrenamientos.', xp: 100, progress: (f) => n(f.workouts, 10) },
  { id: 'entrenamientos-50', title: 'Cincuenta incursiones', detail: 'Registra 50 entrenamientos.', xp: 300, progress: (f) => n(f.workouts, 50) },
  { id: 'entrenamientos-100', title: 'Cien incursiones', detail: 'Registra 100 entrenamientos.', xp: 600, progress: (f) => n(f.workouts, 100) },
  { id: 'racha-4', title: 'Ritmo constante', detail: 'Cumple 4 semanas seguidas.', xp: 150, progress: (f) => n(f.streak, 4) },
  { id: 'racha-12', title: 'Voluntad de acero', detail: 'Cumple 12 semanas seguidas.', xp: 400, progress: (f) => n(f.streak, 12) },
  { id: 'recuperador', title: 'Descansar también cuenta', detail: 'Sube Agilidad a 40 con variedad y recuperación.', xp: 100, progress: (f) => n(f.attributes.find((a) => a.key === 'agilidad')!.value, 40) },
]

export function facts(d: Snapshot, today: string): Facts {
  const fullWeek = d.programs.some((p) => {
    const own = programSessions(p, d.sessions).filter((s) => finished(s) && s.status === 'completada')
    return Array.from({ length: p.weeks }, (_, i) => i + 1).some((w) => {
      const slots = p.schedule.filter((s) => s.week === w && s.skipped !== 'salud')
      return slots.length > 0 && slots.every((s) => own.some((o) => o.scheduledId === s.id))
    })
  })
  return { ...overview(d, today), fullWeek }
}
