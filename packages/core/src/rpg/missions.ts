/** Misiones derivadas de los datos. El descanso programado y las pausas por salud nunca penalizan. */
import type { MissionCheck, Muscle, Program, Session } from '@hunter/core/domain/schemas'
import { needsWeight } from '@hunter/core/lib/units'
import { addDays, weekday } from '@hunter/core/lib/dates'
import { doneSets, finished, onePerSlot } from '@hunter/core/adaptation/performance'
import { cycleFinished, currentWeek, programSessions } from '@hunter/core/training/schedule'
import type { Snapshot } from '@hunter/core/stats/stats'

export interface Mission {
  /** Clave de recompensa: impide cobrar dos veces. */
  key: string; id: string; scope: 'diaria' | 'semanal' | 'mensual'
  title: string; detail: string; now: number; need: number; done: boolean; xp: number
  /** El usuario la confirma a mano. */
  manual?: boolean
}
const m = (x: Omit<Mission, 'done'>): Mission => ({ ...x, now: Math.min(x.now, x.need), done: x.need > 0 && x.now >= x.need })
const entryLogged = (s: Session) => s.entries.filter((e) => doneSets(e).length || e.discomfort === 'dolor').length

/** Texto del botón de las misiones que se confirman a mano. */
export const confirmLabel = (id: string) => (id === 'objetivos' ? 'Ya los he revisado' : 'La he cumplido')
/** Seguimiento de una tarea confirmada a mano: los últimos 7 días, con hoy al final. No juzga los días en blanco. */
export function tracking(checks: MissionCheck[], id: string, today: string) {
  const dates = new Set(checks.filter((c) => c.missionId === id).map((c) => c.date))
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => ({ date, letter: 'LMXJVSD'[weekday(date)], done: dates.has(date) }))
  return { days, text: `${days.filter((x) => x.done).length} de los últimos 7 días` }
}

export function dailyMissions(d: Snapshot, date: string): Mission[] {
  const p = d.programs.find((x) => x.status === 'activo') ?? d.programs.find((x) => x.status === 'archivado' && x.schedule.some((s) => s.date === date))
  const checked = (id: string) => (d.checks.some((c) => c.date === date && c.missionId === id) ? 1 : 0)
  const today = d.sessions.filter((s) => s.date === date)
  const slot = p?.schedule.find((s) => s.date === date)
  const review = m({ key: `m:d:${date}:objetivos`, id: 'objetivos', scope: 'diaria', title: 'Revisar los objetivos del día', detail: 'Abre el plan de hoy y confirma que lo has leído.', now: checked('objetivos'), need: 1, xp: 10, manual: true })
  const rest = m({ key: `m:d:${date}:recuperacion`, id: 'recuperacion', scope: 'diaria', title: 'Tarea de recuperación', detail: 'Camina 15 minutos, haz movilidad suave o prepara una buena noche de sueño.', now: checked('recuperacion'), need: 1, xp: 20, manual: true })
  if ((slot && !slot.skipped) || today.length) {
    const best = today.find(finished) ?? today[0]
    return [
      m({ key: `m:d:${date}:entrenar`, id: 'entrenar', scope: 'diaria', title: 'Completar el entrenamiento programado', detail: 'Una sesión parcial también se guarda; esta misión pide completarla.', now: best?.status === 'completada' ? 1 : 0, need: 1, xp: 40 }),
      m({ key: `m:d:${date}:registrar`, id: 'registrar', scope: 'diaria', title: 'Registrar todos los ejercicios', detail: 'Al menos una serie con repeticiones en cada ejercicio.', now: best ? entryLogged(best) : 0, need: best?.entries.length ?? p?.days.find((x) => x.id === slot?.dayId)?.items.length ?? 1, xp: 20 }),
      review, rest,
    ]
  }
  return [review, rest]
}

export function weeklyMissions(d: Snapshot, p: Program, week: number): Mission[] {
  const slots = p.schedule.filter((s) => s.week === week && s.skipped !== 'salud')
  const own = programSessions(p, d.sessions).filter((s) => finished(s) && s.week === week)
  const map = new Map(d.exercises.map((e) => [e.id, e]))
  const planned = new Set<Muscle>(slots.flatMap((s) => p.days.find((x) => x.id === s.dayId)?.focus ?? []))
  const worked = new Set(own.flatMap((s) => s.entries.filter((e) => doneSets(e).length).map((e) => map.get(e.exerciseId)?.primary)))
  const sets = own.flatMap((s) => s.entries.flatMap((e) => doneSets(e).map((x) => ({ x, ex: map.get(e.exerciseId) }))))
  const full = sets.filter(({ x, ex }) => x.weightKg != null || (ex && !needsWeight(ex))).length
  const from = addDays(p.startDate, (week - 1) * 7), to = addDays(from, 6)
  const recov = new Set(d.checks.filter((c) => c.missionId === 'recuperacion' && c.date >= from && c.date <= to).map((c) => c.date)).size
  const k = (id: string) => `m:w:${p.id}:${week}:${id}`
  return [
    m({ key: k('sesiones'), id: 'sesiones', scope: 'semanal', title: 'Completar las sesiones de la semana', detail: 'Solo cuentan las programadas; entrenar más no da ventaja.', now: onePerSlot(own).filter((s) => s.status === 'completada').length, need: slots.length, xp: 100 }),
    m({ key: k('musculos'), id: 'musculos', scope: 'semanal', title: 'Trabajar los grupos previstos', detail: 'Al menos una serie en cada grupo muscular del plan.', now: [...planned].filter((x) => worked.has(x)).length, need: planned.size, xp: 60 }),
    m({ key: k('registro'), id: 'registro', scope: 'semanal', title: 'Registrar el progreso', detail: 'Peso y repeticiones en 30 series, o en todas las que tenga tu semana.', now: full, need: Math.min(30, Math.max(1, slots.reduce((a, s) => a + (p.days.find((x) => x.id === s.dayId)?.items.reduce((b, i) => b + i.sets, 0) ?? 0), 0) * 0.8 | 0)), xp: 40 }),
    m({ key: k('constancia'), id: 'constancia', scope: 'semanal', title: 'Cuidar la recuperación', detail: 'Completa la tarea de recuperación en 3 días distintos.', now: recov, need: 3, xp: 40 }),
  ]
}

export function monthlyMissions(d: Snapshot, p: Program): Mission[] {
  const own = programSessions(p, d.sessions).filter(finished)
  const due = p.schedule.filter((s) => s.skipped !== 'salud').length
  const report = d.reports.find((r) => r.programId === p.id)
  const improved = report?.analyses.filter((a) => a.verdict === 'progresa' || a.verdict === 'listo-para-subir').length ?? 0
  const k = (id: string) => `m:m:${p.id}:${id}`
  return [
    m({ key: k('ciclo'), id: 'ciclo', scope: 'mensual', title: 'Completar el ciclo', detail: 'Haz al menos el 80 % de las sesiones programadas.', now: own.length, need: Math.max(1, Math.ceil(due * 0.8)), xp: 250 }),
    m({ key: k('cumplimiento'), id: 'cumplimiento', scope: 'mensual', title: 'Constancia sólida', detail: 'Completa del todo el 60 % de las sesiones.', now: own.filter((s) => s.status === 'completada').length, need: Math.max(1, Math.ceil(due * 0.6)), xp: 120 }),
    m({ key: k('evaluacion'), id: 'evaluacion', scope: 'mensual', title: 'Evaluación mensual', detail: 'Genera el informe al terminar el ciclo.', now: report ? 1 : 0, need: 1, xp: 100 }),
    m({ key: k('rendimiento'), id: 'rendimiento', scope: 'mensual', title: 'Mejorar en 2 ejercicios', detail: 'Se comprueba en la evaluación mensual.', now: improved, need: 2, xp: 120 }),
  ]
}

export function activeMissions(d: Snapshot, today: string) {
  const p = d.programs.find((x) => x.status === 'activo')
  return {
    daily: dailyMissions(d, today),
    weekly: p && today >= p.startDate && !(cycleFinished(p, d.sessions, today) && today > addDays(p.startDate, p.weeks * 7 - 1)) ? weeklyMissions(d, p, currentWeek(p, today)) : [],
    monthly: p ? monthlyMissions(d, p) : [],
  }
}
