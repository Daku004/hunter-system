/** Reglas de los planes. Reciben un plan y devuelven otro; guardar es cosa de cada plataforma. */
import type { Exercise, PlanItem, Profile, Program, Scheduled, Session } from '@hunter/core/domain/schemas'
import { clone, type Env } from '@hunter/core/env'
import { applyChanges, defaultEngine } from '@hunter/core/adaptation/ruleEngine'
import { knownWeights } from '@hunter/core/adaptation/performance'
import type { Inventory } from '@hunter/core/arsenal/inventory'
import type { Snapshot } from '@hunter/core/stats/stats'
import { focusOf, generateProgram } from '@hunter/core/training/generator'
import { buildSchedule, pickDays, remapWeekdays } from '@hunter/core/training/schedule'
import { displayValue, fmtWeight, fromUnit, readNumber, writeNumber, type Unit } from '@hunter/core/lib/units'
import { cycleEnd } from '@hunter/core/training/schedule'
import { fmtDay } from '@hunter/core/lib/dates'
import { mapOf, newItem, type World } from './world'

/** Propuesta desde cero a partir del perfil, conservando cargas ya conocidas. */
export function freshProposal(d: Snapshot, inventory: Inventory, env: Env): Program {
  if (!d.profile) throw new Error('Primero configura tu perfil.')
  const last = d.programs.filter((p) => p.status === 'activo' || p.status === 'archivado').sort((a, b) => b.cycle - a.cycle)[0]
  return generateProgram({
    profile: d.profile, exercises: d.exercises, inventory, env, startDate: env.today, cycle: (last?.cycle ?? 0) + 1, previousId: last?.id,
    knownWeights: knownWeights(d.sessions, mapOf(d.exercises), inventory.gymId),
  })
}
export function toggleChange(p: Program, changeId: string, accepted: boolean, exercises: Exercise[], env: Env): Program {
  const changes = p.changes.map((c) => (c.id === changeId ? { ...c, accepted } : c))
  return { ...p, changes, ...applyChanges(p.baseDays ?? p.days, p.basePhases ?? p.phases, changes, exercises), updatedAt: env.now }
}
/** Activa la propuesta y archiva el plan anterior. Devuelve todos los planes que hay que guardar. */
export function approve(proposal: Program | undefined, programs: Program[], sessions: Session[], profile: Profile | undefined, startDate: string, env: Env): Program[] {
  if (!proposal || !profile || proposal.status !== 'propuesto') throw new Error('Esta propuesta ya no está disponible.')
  if (sessions.some((s) => s.status === 'activa')) throw new Error('Termina la sesión en curso antes de cambiar de plan.')
  const now = env.now
  return [
    ...programs.filter((p) => p.status === 'activo').map((p) => ({ ...p, status: 'archivado' as const, endedAt: now, updatedAt: now })),
    { ...proposal, status: 'activo', startDate, schedule: buildSchedule(proposal.days, pickDays(profile.trainingDays, proposal.days.length), startDate, proposal.weeks), approvedAt: now, updatedAt: now },
  ]
}
export const reject = (p: Program, env: Env): Program => ({ ...p, status: 'rechazado', updatedAt: env.now })

/** Informe del ciclo y propuesta siguiente. El plan actual sigue activo hasta que se apruebe la nueva. */
export function evaluate(d: Snapshot, programId: string, inventory: Inventory, env: Env) {
  const program = d.programs.find((p) => p.id === programId)
  if (!d.profile || !program) throw new Error('No se encontró el ciclo a evaluar.')
  if (d.sessions.some((s) => s.status === 'activa')) throw new Error('Termina la sesión en curso antes de evaluar el ciclo.')
  const ctx = { profile: d.profile, program, sessions: d.sessions, exercises: d.exercises, today: env.today, inventory, env, previousReport: d.reports.find((r) => r.programId === program.previousId) }
  const report = defaultEngine.analyze(ctx)
  return { report, next: defaultEngine.propose(ctx, report) }
}

/** Edita un plan dejando registro para interpretar bien los resultados. */
export function edit(program: Program, text: string, exercises: Exercise[], env: Env, fn: (p: Program) => void): Program {
  const p = clone(program), map = mapOf(exercises)
  fn(p)
  p.days = p.days.map((d) => ({ ...d, focus: focusOf(d.items, map) }))
  // En una propuesta la edición manual pasa a ser la nueva base: los cambios ya aplicados quedan fijados.
  if (p.status === 'propuesto' && p.baseDays) { p.baseDays = undefined; p.basePhases = undefined; p.changes = p.changes.filter((c) => c.accepted) }
  p.edits = [...p.edits, { at: env.now, source: 'usuario', text }]
  p.updatedAt = env.now
  return p
}
const inDay = (p: Program, dayId: string, fn: (items: PlanItem[]) => PlanItem[]) => { p.days = p.days.map((d) => (d.id === dayId ? { ...d, items: fn(d.items) } : d)) }

/** Casillas para editar un ejercicio del plan. El peso va en la unidad que marca el equipo. */
export interface ItemForm { sets: string; repMin: string; repMax: string; rest: string; weight: string; note: string }
export const itemForm = (i: PlanItem, unit: Unit): ItemForm => ({ sets: `${i.sets}`, repMin: `${i.repMin}`, repMax: `${i.repMax}`, rest: `${i.restSec}`, weight: writeNumber(i.weightKg == null ? null : displayValue(i.weightKg, unit)), note: i.note })
/** Comprueba lo escrito y dice qué cambia. null si no cambia nada. */
export function readItem(item: PlanItem, f: ItemForm, unit: Unit, name: string): { patch: Partial<PlanItem>; text: string } | null {
  const [sets, lo, hi, rest, w] = [f.sets, f.repMin, f.repMax, f.rest, f.weight].map(readNumber)
  const whole = (n: number | null, min: number, max: number): n is number => Number.isInteger(n) && n! >= min && n! <= max
  if (!whole(sets, 1, 10) || !whole(lo, 1, 600) || !whole(hi, 1, 600) || !whole(rest, 0, 600)) throw new Error('Usa números enteros: de 1 a 10 series y hasta 600 segundos de descanso.')
  if (lo > hi) throw new Error('El mínimo de repeticiones no puede superar al máximo.')
  const kg = w == null ? null : fromUnit(w, unit), note = f.note.slice(0, 500), same = w === (item.weightKg == null ? null : displayValue(item.weightKg, unit))
  if (kg != null && !(kg >= 0 && kg <= 1000)) throw new Error('Revisa el peso.')
  const diff = [sets !== item.sets && `series ${item.sets} a ${sets}`, (lo !== item.repMin || hi !== item.repMax) && `repeticiones ${item.repMin}-${item.repMax} a ${lo}-${hi}`, !same && `peso ${fmtWeight(item.weightKg, unit)} a ${fmtWeight(kg, unit)}`, rest !== item.restSec && `descanso ${item.restSec} a ${rest} s`, note !== item.note && 'nota'].filter(Boolean)
  if (!diff.length) return null
  return { patch: { sets, repMin: lo, repMax: hi, restSec: rest, note, ...(same ? {} : { weightKg: kg, weightSource: kg == null ? 'por-calibrar' as const : 'manual' as const }) }, text: `${name}: ${diff.join(', ')}.` }
}
/** Lo que conviene saber antes de evaluar un ciclo sin terminar. */
export const earlyText = (p: Program) => `El ciclo termina el ${fmtDay(cycleEnd(p)).toLowerCase()}. Con menos sesiones habrá menos datos y el sistema será más prudente. Podrás repetir la evaluación más adelante.`

export const updateItem = (p: Program, dayId: string, itemId: string, patch: Partial<PlanItem>, text: string, ex: Exercise[], env: Env) =>
  edit(p, text, ex, env, (x) => inDay(x, dayId, (l) => l.map((i) => (i.id === itemId ? { ...i, ...patch } : i))))
export const removeItem = (p: Program, dayId: string, itemId: string, name: string, ex: Exercise[], env: Env) =>
  edit(p, `Eliminado: ${name}.`, ex, env, (x) => inDay(x, dayId, (l) => l.filter((i) => i.id !== itemId)))
export const moveItem = (p: Program, dayId: string, itemId: string, dir: -1 | 1, name: string, ex: Exercise[], env: Env) =>
  edit(p, `Cambiado el orden de ${name}.`, ex, env, (x) => inDay(x, dayId, (l) => {
    const i = l.findIndex((y) => y.id === itemId), j = i + dir, out = [...l]
    if (i >= 0 && j >= 0 && j < out.length) [out[i], out[j]] = [out[j], out[i]]
    return out
  }))
export const addItem = (p: Program, dayId: string, ex: Exercise, w: World) => {
  const item = newItem(ex, 'accesorio', w)
  return edit(p, `Añadido: ${ex.name}.`, w.exercises, w.env, (x) => inDay(x, dayId, (l) => [...l, item]))
}
export const swapItem = (p: Program, dayId: string, item: PlanItem, ex: Exercise, oldName: string, w: World) => {
  const it = { ...newItem(ex, item.role, w), sets: item.sets }
  return edit(p, `${oldName} cambiado por ${ex.name}.`, w.exercises, w.env, (x) => inDay(x, dayId, (l) => l.map((i) => (i.id === item.id ? it : i))))
}
export const moveSlot = (p: Program, slotId: string, date: string, ex: Exercise[], env: Env) =>
  edit(p, `Sesión reprogramada al ${date}.`, ex, env, (x) => { x.schedule = x.schedule.map((s) => (s.id === slotId ? { ...s, date, skipped: undefined } : s)) })
export const skipSlot = (p: Program, slotId: string, reason: Scheduled['skipped'], ex: Exercise[], env: Env) =>
  edit(p, reason ? `Sesión omitida (${reason === 'salud' ? 'salud o recuperación' : 'otro motivo'}).` : 'Sesión recuperada.', ex, env, (x) => { x.schedule = x.schedule.map((s) => (s.id === slotId ? { ...s, skipped: reason } : s)) })
export const changeWeekdays = (p: Program, sessions: Session[], weekdays: number[], ex: Exercise[], env: Env) =>
  edit(p, 'Días de entrenamiento actualizados.', ex, env, (x) => { x.schedule = remapWeekdays(x, sessions, weekdays, env.today) })
