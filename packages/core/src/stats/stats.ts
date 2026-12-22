/** Estadísticas calculadas siempre a partir de los registros guardados. */
import type { Exercise, Profile, Program, Report, Session, XpEvent, MissionCheck, Achievement, PersonalGoal } from '@hunter/core/domain/schemas'
import { addDays, cmp, diffDays, mondayOf } from '@hunter/core/lib/dates'
import { byDate, doneSets, entryVolume, findRecords, finished, inOrder, onePerSlot } from '@hunter/core/adaptation/performance'
import { programSessions, slotState } from '@hunter/core/training/schedule'
import { levelFromXp, rankFor } from '@hunter/core/rpg/levels'

export interface Snapshot {
  profile?: Profile; exercises: Exercise[]; programs: Program[]; sessions: Session[]; reports: Report[]
  xp: XpEvent[]; checks: MissionCheck[]; achievements: Achievement[]; goals: PersonalGoal[]
}
export const minutesOf = (s: Session) => (s.finishedAt ? Math.min(300, (s.finishedAt - s.startedAt) / 60000) : 0)

/** Semanas naturales seguidas con el trabajo previsto hecho. La semana en curso suma, pero no rompe la racha. */
/** Mismo orden de lectura en cualquier base de datos: las recompensas no pueden depender de él. */
export const ordered = (d: Snapshot): Snapshot => ({
  ...d, sessions: inOrder(d.sessions), programs: [...d.programs].sort((a, b) => a.cycle - b.cycle || a.createdAt - b.createdAt || cmp(a.id, b.id)),
  goals: [...d.goals].sort((a, b) => a.createdAt - b.createdAt || cmp(a.id, b.id)),
})
export function weekStreak(programs: Program[], sessions: Session[], today: string): number {
  const live = programs.filter((p) => p.status === 'activo' || p.status === 'archivado')
  if (!live.length) return 0
  const first = live.map((p) => p.startDate).sort()[0]
  let streak = 0
  for (let mon = mondayOf(today); addDays(mon, 6) >= first; mon = addDays(mon, -7)) {
    const sun = addDays(mon, 6)
    const done = onePerSlot(sessions.filter((s) => finished(s) && s.date >= mon && s.date <= sun)).length
    const slots = live.flatMap((p) => p.schedule.filter((s) => s.date >= mon && s.date <= sun && (!p.endedAt || s.date <= addDays(p.startDate, 27))
      && !(p.status === 'archivado' && slotState(s, programSessions(p, sessions), today) === 'pendiente')))
    const due = slots.filter((s) => s.skipped !== 'salud').length
    const current = today <= sun
    if (due === 0 && done === 0) { if (slots.length || current) continue; break } // semana justificada o en curso: neutra
    if (done >= Math.max(1, Math.ceil(due * 0.75))) streak++
    else if (!current) break
  }
  return streak
}

export interface Overview {
  level: ReturnType<typeof levelFromXp>; rank: ReturnType<typeof rankFor>
  workouts: number; monthWorkouts: number; minutes: number; records: ReturnType<typeof findRecords>
  streak: number; weekDone: number; weekPlanned: number; avgCompliance: number; cycles: number
  sets: number; volumeKg: number; attributes: Attribute[]
}
export interface Attribute { key: string; label: string; value: number; rule: string }

const curve = (x: number, scale: number) => Math.min(100, Math.round(10 + 90 * (1 - Math.exp(-x / scale))))

export function overview(d: Snapshot, today: string): Overview {
  const map = new Map(d.exercises.map((e) => [e.id, e]))
  const done = d.sessions.filter(finished).sort(byDate)
  const records = findRecords(done, map)
  const sets = done.reduce((a, s) => a + s.entries.reduce((b, e) => b + doneSets(e).length, 0), 0)
  const volumeKg = done.reduce((a, s) => a + s.entries.reduce((b, e) => b + entryVolume(e, map.get(e.exerciseId)), 0), 0)
  const level = levelFromXp(d.xp.reduce((a, x) => a + x.amount, 0))
  const avgCompliance = d.reports.length ? d.reports.reduce((a, r) => a + r.compliance, 0) / d.reports.length : 0
  const cycles = d.reports.length
  const mon = mondayOf(today), sun = addDays(mon, 6)
  const active = d.programs.find((p) => p.status === 'activo')
  const weekSlots = active?.schedule.filter((s) => s.date >= mon && s.date <= sun && s.skipped !== 'salud') ?? []
  const streak = weekStreak(d.programs, d.sessions, today)
  const missions = d.xp.filter((x) => x.kind === 'mision').length
  const weightPr = records.filter((r) => r.kind === 'peso').length, repPr = records.length - weightPr
  const patterns = new Set(done.flatMap((s) => s.entries.filter((e) => doneSets(e).length).map((e) => map.get(e.exerciseId)?.pattern)))
  const recoveryTasks = d.checks.filter((c) => c.missionId === 'recuperacion').length
  const attributes: Attribute[] = [
    { key: 'fuerza', label: 'Fuerza', value: curve(weightPr * 2 + repPr, 40), rule: 'Récords de peso (2 puntos) y de repeticiones (1 punto).' },
    { key: 'resistencia', label: 'Resistencia', value: curve(sets, 900), rule: 'Series completadas en total.' },
    { key: 'agilidad', label: 'Agilidad', value: curve(patterns.size * 3 + recoveryTasks, 60), rule: 'Variedad de patrones de movimiento (3 puntos cada uno) y tareas de recuperación.' },
    { key: 'disciplina', label: 'Disciplina', value: curve(missions, 120), rule: 'Misiones cumplidas.' },
    { key: 'consistencia', label: 'Consistencia', value: curve(streak * 3 + done.length * 0.5, 70), rule: 'Semanas seguidas cumplidas (3 puntos) y entrenamientos (medio punto).' },
  ]
  return {
    level, rank: rankFor({ level: level.level, workouts: done.length, cycles, avgCompliance }), workouts: done.length,
    monthWorkouts: new Set(done.filter((s) => s.date.slice(0, 7) === today.slice(0, 7)).map((s) => s.date)).size,
    minutes: Math.round(done.reduce((a, s) => a + minutesOf(s), 0)), records, streak,
    weekDone: done.filter((s) => s.date >= mon && s.date <= sun).length, weekPlanned: weekSlots.length,
    avgCompliance, cycles, sets, volumeKg, attributes,
  }
}

/** Entrenamientos por semana natural, incluidas las semanas a cero. */
export function weeklySeries(sessions: Session[], today: string, weeks = 8) {
  const done = sessions.filter(finished)
  return Array.from({ length: weeks }, (_, i) => {
    const mon = addDays(mondayOf(today), -7 * (weeks - 1 - i)), sun = addDays(mon, 6)
    return { week: mon, count: done.filter((s) => s.date >= mon && s.date <= sun).length }
  })
}
export const daysSince = (iso: string, today: string) => diffDays(iso, today)
