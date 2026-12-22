/** Lectura del historial: convierte sesiones en series comparables por ejercicio. */
import { cmp } from '@hunter/core/lib/dates'
import type { Entry, Exercise, PersonalRecord, Session } from '@hunter/core/domain/schemas'
import { volumeFactor } from '@hunter/core/lib/units'

export interface Performance {
  gymId?: string
  /** Orden de dificultad de la carga. En máquinas asistidas más kilos son más ayuda, así que cuenta en negativo. */
  rank: number
  sessionId: string; date: string; week: number; phase: Session['phase']; entry: Entry
  reps: number[]; topKg: number; volumeKg: number; e1rm: number; avgRir: number | null
  allHit: boolean; setsMissing: boolean; belowMin: boolean
}
/** Terminada y no apartada de los cálculos. */
export const finished = (s: Session) => s.status !== 'activa' && !s.excluded
/** Un día del plan cuenta una vez aunque tenga dos sesiones: se queda la más completa. */
export function onePerSlot(sessions: Session[]): Session[] {
  const best = new Map<string, Session>()
  for (const s of sessions) { const k = s.scheduledId ? `${s.programId}|${s.scheduledId}` : s.id, had = best.get(k); if (!had || (had.status !== 'completada' && s.status === 'completada')) best.set(k, s) }
  return [...best.values()]
}
/** Orden único: ni la base de datos ni una importación deben influir en el resultado. */
export const byDate = (a: Session, b: Session) => cmp(a.date, b.date) || a.startedAt - b.startedAt || cmp(a.id, b.id)
export const inOrder = (sessions: Session[]) => [...sessions].sort(byDate)
export const doneSets = (e: Entry) => e.sets.filter((s) => s.done && (s.reps ?? 0) > 0)
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)

/** RIR efectivo: el registrado o el equivalente aproximado 10 − RPE. */
export const entryRir = (e: Entry) =>
  mean(doneSets(e).flatMap((s) => (s.rir != null ? [s.rir] : s.rpe != null ? [10 - s.rpe] : [])))

export function entryVolume(e: Entry, ex?: Exercise) {
  if (ex?.metric === 'segundos' || ex?.loadType === 'asistida') return 0
  return doneSets(e).reduce((a, s) => a + (s.weightKg ?? 0) * s.reps! * volumeFactor(ex), 0)
}

export function performances(exerciseId: string, sessions: Session[], ex?: Exercise): Performance[] {
  return sessions.filter(finished).sort(byDate).flatMap((s) => s.entries.filter((e) => e.exerciseId === exerciseId).flatMap((entry) => {
    const done = doneSets(entry)
    if (!done.length) return []
    const reps = done.map((d) => d.reps!)
    const { sets, repMin, repMax } = entry.target
    const help = ex?.loadType === 'asistida', kgs = done.map((d) => d.weightKg ?? 0), topKg = help ? Math.min(...kgs) : Math.max(...kgs)
    return [{
      gymId: s.gymId, rank: help ? -topKg : topKg, sessionId: s.id, date: s.date, week: s.week, phase: s.phase, entry, reps,
      topKg, volumeKg: entryVolume(entry, ex),
      e1rm: help ? 0 : Math.max(...done.map((d) => (d.weightKg ?? 0) * (1 + d.reps! / 30))), avgRir: entryRir(entry),
      allHit: !entry.cut && done.length >= sets && reps.every((r) => r >= repMax),
      setsMissing: !entry.cut && done.length < sets, belowMin: mean(reps)! < repMin,
    }]
  }))
}

/**
 * Máquinas y poleas marcan valores propios: 40 kg en una no equivalen a 40 kg en otra.
 * Para ellas solo se comparan sesiones del mismo gimnasio.
 */
export const machineBound = (ex?: Pick<Exercise, 'loadType'>) => !!ex && ['maquina', 'polea', 'asistida'].includes(ex.loadType)
export const comparable = (sessions: Session[], ex: Exercise | undefined, gymId?: string) =>
  machineBound(ex) && gymId ? sessions.filter((s) => !s.gymId || s.gymId === gymId) : sessions

/** Carga de trabajo más reciente fuera de semanas de recuperación. */
export function lastWorkingWeight(ex: Exercise, sessions: Session[], gymId?: string): number | null {
  const list = performances(ex.id, comparable(sessions, ex, gymId), ex)
  const p = list.filter((x) => x.phase !== 'recuperacion').at(-1) ?? list.at(-1)
  return p && p.topKg > 0 ? p.topKg : null
}
export const knownWeights = (sessions: Session[], map: Map<string, Exercise>, gymId?: string) => {
  const out = new Map<string, number>()
  for (const id of new Set(sessions.flatMap((s) => s.entries.map((e) => e.exerciseId)))) {
    const ex = map.get(id), w = ex && lastWorkingWeight(ex, sessions, gymId)
    if (w) out.set(id, w)
  }
  return out
}

/** Récords personales. La primera sesión de cada ejercicio es la referencia, no un récord. */
export function findRecords(sessions: Session[], map: Map<string, Exercise>): PersonalRecord[] {
  const out: PersonalRecord[] = []
  for (const id of new Set(sessions.flatMap((s) => s.entries.map((e) => e.exerciseId)))) {
    const ex = map.get(id)
    /** Mejor marca por gimnasio en máquinas y poleas; única en el resto. */
    const best = new Map<string, { kg: number; rank: number; reps: number }>()
    for (const p of performances(id, sessions, ex)) {
      if (p.entry.discomfort === 'dolor') continue // no se celebra una marca hecha con dolor
      const key = machineBound(ex) ? p.gymId ?? '' : ''
      const reps = Math.max(...doneSets(p.entry).filter((s) => (s.weightKg ?? 0) === p.topKg).map((s) => s.reps!))
      const top = best.get(key), now = { kg: p.topKg, rank: p.rank, reps }
      if (!top) { best.set(key, now); continue }
      const base = { exerciseId: id, name: ex?.name ?? id, weightKg: p.topKg, reps, date: p.date }
      if (p.rank > top.rank + 0.01) {
        out.push({ ...base, kind: 'peso', previous: `${top.kg}` })
        best.set(key, now)
      } else if (Math.abs(p.rank - top.rank) <= 0.01 && reps > top.reps) {
        out.push({ ...base, kind: 'repeticiones', previous: `${top.reps}` })
        top.reps = reps
      }
    }
  }
  return out.sort((a, b) => cmp(b.date, a.date))
}
