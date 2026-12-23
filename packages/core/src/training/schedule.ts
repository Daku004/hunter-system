import type { PlanDay, Program, Scheduled, Session } from '@hunter/core/domain/schemas'
import { addDays, cmp, diffDays, weekday } from '@hunter/core/lib/dates'

/** Elige n días lo más repartidos posible entre los disponibles. */
export function pickDays(available: number[], n: number): number[] {
  const days = [...new Set(available)].sort((a, b) => a - b)
  if (days.length <= n) return days
  let best = days.slice(0, n), score = -1
  const walk = (i: number, cur: number[]) => {
    if (cur.length === n) {
      const gaps = cur.map((d, k) => (k ? d - cur[k - 1] : d + 7 - cur[n - 1]))
      const s = Math.min(...gaps) * 100 - Math.max(...gaps)
      if (s > score) { score = s; best = cur }
      return
    }
    for (let k = i; k < days.length; k++) walk(k + 1, [...cur, days[k]])
  }
  walk(0, [])
  return best
}

const dateInWeek = (start: string, week: number, wd: number) => {
  const from = addDays(start, (week - 1) * 7)
  return addDays(from, (wd - weekday(from) + 7) % 7)
}

/** Cada semana del ciclo es una ventana de 7 días desde la fecha de inicio; los días van en orden cronológico. */
export function buildSchedule(days: PlanDay[], weekdays: number[], start: string, weeks: number): Scheduled[] {
  const ordered = [...weekdays].sort((a, b) => ((a - weekday(start) + 7) % 7) - ((b - weekday(start) + 7) % 7))
  const out: Scheduled[] = []
  for (let w = 1; w <= weeks; w++)
    days.forEach((d, i) => out.push({ id: `w${w}-${d.id}`, week: w, dayId: d.id, date: dateInWeek(start, w, ordered[i % ordered.length]) }))
  return out
}

/** Lo previsto y lo hecho en una fecha. Una sesión hecha otro día aparece en la fecha en que se hizo. */
export function agenda(programs: Program[], sessions: Session[], today: string, date: string) {
  const slots = programs.filter((p) => p.status === 'activo' || p.status === 'archivado').flatMap((program) => program.schedule.filter((s) => s.date === date).map((slot) => ({ program, slot, state: slotState(slot, programSessions(program, sessions), today) })))
    .filter((x) => x.program.status === 'activo' || x.state === 'completada' || x.state === 'parcial')
  return { slots, extra: sessions.filter((s) => s.date === date && s.status !== 'activa' && !slots.some((x) => x.slot.id === s.scheduledId && x.program.id === s.programId)) }
}
export type SlotState = 'completada' | 'parcial' | 'activa' | 'omitida' | 'hoy' | 'pendiente' | 'atrasada'
export function slotState(s: Scheduled, sessions: Session[], today: string): SlotState {
  const ses = sessions.find((x) => x.scheduledId === s.id && !x.excluded)
  if (ses) return ses.status
  if (s.skipped) return 'omitida'
  return s.date === today ? 'hoy' : s.date < today ? 'atrasada' : 'pendiente'
}
export const programSessions = (p: Program, sessions: Session[]) => sessions.filter((s) => s.programId === p.id)

/** Próxima sesión sin hacer: primero hoy, luego atrasadas recientes, luego futuras. */
export function nextSlot(p: Program, sessions: Session[], today: string): Scheduled | undefined {
  const own = programSessions(p, sessions)
  const open = p.schedule.filter((s) => ['hoy', 'pendiente', 'atrasada', 'activa'].includes(slotState(s, own, today))).sort((a, b) => cmp(a.date, b.date))
  return open.find((s) => slotState(s, own, today) === 'activa') ?? open.find((s) => s.date === today)
    ?? open.find((s) => s.date < today && diffDays(s.date, today) <= 3) ?? open.find((s) => s.date > today) ?? open.at(-1)
}
export const cycleEnd = (p: Program) => addDays(p.startDate, p.weeks * 7 - 1)
export function cycleFinished(p: Program, sessions: Session[], today: string) {
  if (today > cycleEnd(p)) return true
  const own = programSessions(p, sessions)
  return p.schedule.every((s) => ['completada', 'parcial', 'omitida'].includes(slotState(s, own, today)))
}
export const currentWeek = (p: Program, today: string) => Math.min(p.weeks, Math.max(1, Math.floor(diffDays(p.startDate, today) / 7) + 1))

/** Mueve las sesiones pendientes desde hoy a los nuevos días de la semana; lo ya hecho no se toca. */
export function remapWeekdays(p: Program, sessions: Session[], weekdays: number[], today: string): Scheduled[] {
  const own = programSessions(p, sessions)
  const fresh = buildSchedule(p.days, pickDays(weekdays, p.days.length), p.startDate, p.weeks)
  return p.schedule.map((s) => {
    if (!['hoy', 'pendiente'].includes(slotState(s, own, today))) return s
    const target = fresh.find((f) => f.id === s.id)
    return target && target.date >= today ? { ...s, date: target.date } : s
  })
}
