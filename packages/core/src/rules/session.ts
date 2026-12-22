/** Reglas de una sesión de entrenamiento. Reciben una sesión y devuelven otra; guardar es cosa de cada plataforma. */
import type { Entry, Exercise, PlanItem, Profile, Program, Scheduled, Session, SetLog } from '@hunter/core/domain/schemas'
import { clone, type Env } from '@hunter/core/env'
import { gearFor, loadSpec, type Inventory } from '@hunter/core/arsenal/inventory'
import { doneSets, lastWorkingWeight, machineBound, type Performance } from '@hunter/core/adaptation/performance'
import { needsWeight } from '@hunter/core/lib/units'
import { resolveItem } from '@hunter/core/training/load'
import { mapOf, newItem, type World } from './world'

const blankSets = (n: number, w: number | null): SetLog[] => Array.from({ length: n }, () => ({ weightKg: w, reps: null, done: false }))
/** Copia del equipo usado: sobrevive aunque el inventario cambie o se borre. */
const gearSnap = (ex: Exercise | undefined, inv: Inventory, unit: Profile['unit']): Pick<Entry, 'gear' | 'unit'> => {
  const g = ex && gearFor(ex, inv)
  return g?.length ? { gear: g.map((i) => ({ itemId: i.id, name: i.name })), unit: loadSpec(ex!, unit, inv).unit } : { gear: undefined, unit: undefined }
}
/** Equipo libre ahora mismo; si solo hay equipo ocupado, el del inventario. */
const gearNow = (ex: Exercise, w: World) => gearSnap(ex, gearFor(ex, w.available) ? w.available : w.inventory, w.profile.unit)

const onEntry = (s: Session, entryId: string, fn: (e: Entry) => void) => { const e = s.entries.find((x) => x.id === entryId); if (e) fn(e) }

/** Sesión que hay que continuar en lugar de crear otra: la que está abierta o la ya hecha para ese día. */
export const existingSession = (sessions: Session[], program: Program, slot: Scheduled) =>
  sessions.find((s) => s.status === 'activa') ?? sessions.find((s) => s.scheduledId === slot.id && s.programId === program.id && !s.excluded)

export function begin(program: Program, slot: Scheduled, w: World): Session {
  const map = mapOf(w.exercises), { inventory: inv, env } = w, unit = w.profile.unit
  /** En otro gimnasio, los kilos de máquinas y poleas del plan no valen: se usa el último registro de allí o se calibra. */
  const local = (i: PlanItem): PlanItem => {
    const ex = map.get(i.exerciseId)
    return ex && machineBound(ex) && program.gymId && inv.gymId && program.gymId !== inv.gymId ? { ...i, weightKg: lastWorkingWeight(ex, w.sessions, inv.gymId) } : i
  }
  const day = program.days.find((d) => d.id === slot.dayId), phase = program.phases.find((p) => p.week === slot.week)
  if (!day || !phase) throw new Error('Ese día ya no está en el plan.')
  return {
    id: env.id('s-'), programId: program.id, scheduledId: slot.id, dayId: day.id, dayName: day.name, week: slot.week, phase: phase.phase, date: env.today, gymId: inv.gymId, gymName: inv.gymId && inv.gymName,
    status: 'activa', startedAt: env.now, notes: '', updatedAt: env.now,
    entries: day.items.map((i) => {
      const ex = map.get(i.exerciseId), t = resolveItem(local(i), phase, ex, unit, inv)
      return { id: env.id('e-'), exerciseId: i.exerciseId, itemId: i.id, target: t, sets: blankSets(t.sets, t.weightKg), notes: '', discomfort: 'ninguna', ...gearSnap(ex, inv, unit) }
    }),
  }
}

/**
 * Sustituye un ejercicio solo en esta sesión. El original nunca se pierde: queda en `replacedId`
 * y, si ya tenía series hechas, se conserva entero y el nuevo ocupa las series que faltaban.
 */
export function replaceEntry(session: Session, entryId: string, ex: Exercise, w: World): { session: Session; current: string } {
  const s = clone(session), it = newItem(ex, 'accesorio', w), gear = gearNow(ex, w)
  const i = s.entries.findIndex((x) => x.id === entryId), e = s.entries[i]
  if (!e) throw new Error('Ese ejercicio ya no está en la sesión.')
  s.updatedAt = w.env.now
  const range = { repMin: it.repMin, repMax: it.repMax, weightKg: it.weightKg }
  const done = doneSets(e).length
  // Con series hechas o dolor registrado, el original se queda en la sesión como dato para la evaluación.
  if (done || e.discomfort === 'dolor') {
    const left = Math.max(1, e.target.sets - done), current = w.env.id('e-')
    e.sets = done ? e.sets.filter((x) => x.done) : e.sets.slice(0, 1); e.cut = true
    s.entries.splice(i + 1, 0, { id: current, exerciseId: ex.id, replacedId: e.exerciseId, target: { ...e.target, ...range, sets: left }, sets: blankSets(left, it.weightKg), notes: '', discomfort: 'ninguna', ...gear })
    return { session: s, current }
  }
  e.replacedId = e.replacedId ?? e.exerciseId
  if (e.replacedId === ex.id) e.replacedId = undefined
  e.exerciseId = ex.id; Object.assign(e, gear); e.discomfort = 'ninguna'
  e.target = { ...e.target, ...range }
  e.sets = blankSets(e.target.sets, it.weightKg)
  return { session: s, current: entryId }
}
export function addEntry(session: Session, ex: Exercise, w: World): Session {
  const it = newItem(ex, 'accesorio', w), rir = session.entries[0]?.target.rir ?? 2
  return {
    ...session, updatedAt: w.env.now, entries: [...session.entries, {
      id: w.env.id('e-'), exerciseId: ex.id, target: { sets: it.sets, repMin: it.repMin, repMax: it.repMax, weightKg: it.weightKg, restSec: it.restSec, rir }, sets: blankSets(it.sets, it.weightKg), notes: '', discomfort: 'ninguna', ...gearNow(ex, w),
    }],
  }
}

// ── Series
/** Valores visibles antes de confirmar: serie anterior de hoy, última sesión u objetivo. */
export function setDefaults(e: Entry, i: number, ex: Exercise | undefined, last: Performance | undefined): { weightKg: number | null; reps: number } {
  const set = e.sets[i], prev = e.sets.slice(0, i).filter((x) => x.done).at(-1), loaded = !!ex && (needsWeight(ex) || ex.loadType === 'asistida')
  return { weightKg: set.weightKg ?? prev?.weightKg ?? (loaded ? last?.topKg || null : null), reps: set.reps ?? prev?.reps ?? last?.reps[i] ?? e.target.repMax }
}
/** Motivo por el que no se puede dar por hecha la serie, o null si está bien. */
export function setProblem(ex: Exercise | undefined, weightKg: number | null, reps: number | null): string | null {
  if (ex && needsWeight(ex) && !weightKg) return 'Indica el peso que has usado.'
  if (ex?.loadType === 'asistida' && weightKg == null) return 'Indica la ayuda que marca la máquina. Si no usaste ninguna, pon 0.'
  if (!reps) return ex?.loadType === 'cardio' ? 'Indica los minutos.' : ex?.metric === 'segundos' ? 'Indica los segundos.' : 'Indica las repeticiones. Si no pudiste hacer ninguna, deja la serie sin completar.'
  return null
}
export const completeSet = (entryId: string, i: number, weightKg: number | null, reps: number) => (s: Session) => onEntry(s, entryId, (x) => {
  x.sets[i] = { ...x.sets[i], weightKg, reps, done: true }
  // El peso real pasa a las series siguientes que seguían con el valor recomendado.
  x.sets = x.sets.map((y, k) => (k > i && !y.done && (y.weightKg == null || y.weightKg === x.target.weightKg) ? { ...y, weightKg } : y))
})
export const addSet = (entryId: string) => (s: Session) => onEntry(s, entryId, (x) => { x.sets.push({ weightKg: x.sets.at(-1)?.weightKg ?? null, reps: null, done: false }) })
/** Quita la última serie solo si está sin hacer. */
export const removeSet = (entryId: string) => (s: Session) => onEntry(s, entryId, (x) => { if (x.sets.length > 1 && !x.sets.at(-1)!.done) x.sets.pop() })
/** Nueva carga objetivo para las series que faltan. */
export const retarget = (entryId: string, weightKg: number) => (s: Session) => onEntry(s, entryId, (x) => { x.target.weightKg = weightKg; x.sets = x.sets.map((y) => (y.done ? y : { ...y, weightKg })) })

// ── Cierre
/** Completa = al menos el 80 % de las series y algo hecho en cada ejercicio (los que se pararon por dolor no cuentan). */
export function sessionStatus(s: Session): 'completada' | 'parcial' {
  const list = s.entries.filter((e) => e.discomfort !== 'dolor')
  const planned = (e: Entry) => (e.cut ? doneSets(e).length : e.target.sets)
  const target = list.reduce((a, e) => a + planned(e), 0), done = list.reduce((a, e) => a + Math.min(planned(e), doneSets(e).length), 0)
  return list.length > 0 && list.every((e) => doneSets(e).length) && done >= target * 0.8 ? 'completada' : 'parcial'
}
/** Termina la sesión y toma sus cargas reales como referencia para el plan. */
export function finish(s: Session, program: Program | undefined, o: { recovery?: number; notes: string }, exercises: Exercise[], env: Env): { session: Session; program?: Program } {
  if (!s.entries.some((e) => doneSets(e).length || e.discomfort === 'dolor')) throw new Error('No hay ninguna serie completada. Registra una o descarta la sesión.')
  // Una sesión olvidada abierta no debe inflar el tiempo total.
  const end = env.now - s.updatedAt > 3 * 3600_000 ? s.updatedAt : env.now
  const session: Session = { ...s, status: sessionStatus(s), finishedAt: Math.max(end, s.startedAt), recovery: o.recovery, notes: o.notes, updatedAt: env.now }
  if (s.phase === 'recuperacion' || !program) return { session, program }
  const p = clone(program), map = mapOf(exercises)
  for (const e of s.entries) {
    const kg = Math.max(0, ...doneSets(e).map((x) => x.weightKg ?? 0))
    if (!e.itemId || e.replacedId || !kg || (machineBound(map.get(e.exerciseId)) && p.gymId !== s.gymId)) continue
    for (const d of p.days) for (const i of d.items) if (i.id === e.itemId && (i.weightSource === 'por-calibrar' || i.weightSource === 'estimado')) {
      i.weightKg = kg; i.weightSource = 'historial'
      p.edits.push({ at: env.now, source: 'sistema', text: `Carga de referencia tomada de tu sesión: ${map.get(e.exerciseId)?.name ?? 'ejercicio propio'}.` })
    }
  }
  return { session, program: p }
}
/** Corrige una sesión y, si ya estaba terminada, vuelve a calcular su estado. */
export function revise(session: Session, env: Env, fn: (s: Session) => void): Session {
  const s = clone(session)
  fn(s); s.updatedAt = env.now
  if (s.status !== 'activa') s.status = sessionStatus(s)
  return s
}
/** Aparta una sesión de los cálculos o la devuelve a ellos. */
export const exclude = (s: Session, excluded: boolean, env: Env): Session => { const { excluded: _, ...rest } = s; return { ...rest, ...(excluded ? { excluded: true } : {}), updatedAt: env.now } }
