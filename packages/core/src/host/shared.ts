/** Piezas comunes de las pantallas y acciones para plataformas que no son JavaScript. */
import type { Exercise, PersonalRecord, PlanDay, Program, WeekPhase } from '@hunter/core/domain/schemas'
import { muscleLabel, slotLabel, weightSourceLabel } from '@hunter/core/domain/labels'
import { GEAR_MAP } from '@hunter/core/data/equipment'
import { gearFor, inventoryOf, loadSpec, missingGear, planGaps } from '@hunter/core/arsenal/inventory'
import { cmp, fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { fmtWeight, needsWeight } from '@hunter/core/lib/units'
import { confirmLabel, tracking, type Mission } from '@hunter/core/rpg/missions'
import { computeRewards, type Notice } from '@hunter/core/rpg/rewards'
import { dayMinutes } from '@hunter/core/training/generator'
import { fmtDone, fmtLoad, fmtReps, fmtRest, resolveItem } from '@hunter/core/training/load'
import type { SlotState } from '@hunter/core/training/schedule'
import { apply, exercisesOf, inventory, snapshot, type Changes, type Ctx, type Rec } from './state'

export type Tone = 'info' | 'warn' | 'bad'
export interface Note { tone: Tone; text: string }
export const mapFor = (c: Ctx) => new Map(exercisesOf(c.db).map((e) => [e.id, e]))
export const gearNames = (c: Ctx) => (c.db.customGear.length ? new Map([...GEAR_MAP, ...c.db.customGear.map((g) => [g.id, g] as const)]) : GEAR_MAP)
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// ── Plan
export const dayView = (c: Ctx, p: Program, day: PlanDay, phase?: WeekPhase) => {
  const map = mapFor(c), here = inventory(c.db), inv = inventoryOf(c.db.gyms.find((g) => g.id === p.gymId) ?? c.db.gyms.find((g) => g.id === here.gymId)), unit = c.db.profile[0].unit, names = gearNames(c)
  return {
    id: day.id, title: `Día ${p.days.indexOf(day) + 1}: ${day.name}`, detail: `${day.focus.map((m) => muscleLabel[m]).join(', ')} · unos ${dayMinutes(day, map)} min`,
    items: day.items.map((i) => {
      const ex = map.get(i.exerciseId), r = resolveItem(i, phase ?? { week: 1, phase: 'progresion', rir: 2, setDelta: 0, loadFactor: 1, description: '' }, ex, unit, inv), u = ex ? loadSpec(ex, unit, inv).unit : unit
      const miss = ex ? missingGear(ex, here, names) : []
      return {
        id: i.id, exerciseId: i.exerciseId, name: ex?.name ?? 'Ejercicio eliminado', dose: `${r.sets} × ${fmtReps(r, ex)}`, load: fmtLoad(r.weightKg, u, ex), open: r.weightKg == null && !!ex && needsWeight(ex),
        detail: `Descanso ${fmtRest(r.restSec)}${ex && needsWeight(ex) && i.weightKg != null ? ` · ${weightSourceLabel[i.weightSource]}` : ''}${i.note ? ` · ${i.note}` : ''}`, missing: miss.length ? `Falta en ${here.gymName}: ${miss.join(', ')}` : '',
      }
    }),
  }
}
export function gymFit(c: Ctx, p: Program): Note | null {
  const inv = inventory(c.db), gaps = planGaps(p, mapFor(c), inv)
  if (gaps.length) return { tone: 'warn', text: `${gaps.length === 1 ? 'Un ejercicio del plan no se puede' : `${gaps.length} ejercicios del plan no se pueden`} hacer en «${inv.gymName}»: ${gaps.slice(0, 4).map((e) => e.name).join(', ')}${gaps.length > 4 ? ` y ${gaps.length - 4} más` : ''}.` }
  if (p.gymId && inv.gymId && p.gymId !== inv.gymId) return { tone: 'info', text: `Este plan se creó para «${p.gymName}» y ahora entrenas en «${inv.gymName}». Todos los ejercicios se pueden hacer aquí; en máquinas y poleas tendrás que ajustar el peso.` }
  return null
}
export const stateLabel = (s: SlotState) => slotLabel[s]
export const activeOf = (c: Ctx) => c.db.programs.find((p) => p.status === 'activo')
export const proposalOf = (c: Ctx) => c.db.programs.find((p) => p.status === 'propuesto')
export const brief = (c: Ctx, e: Exercise) => ({ id: e.id, name: e.name, sub: `${muscleLabel[e.primary]} · ${gearFor(e, inventory(c.db, c.env.now))?.map((g) => g.name).join(', ') || 'Peso corporal'}` })
export const when = (ms: number) => fmtDay(toISO(new Date(ms))).toLowerCase()
/** Orden alfabético sin acentos. */
export const byName = (a: { name: string }, b: { name: string }) => { const k = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return cmp(k(a.name), k(b.name)) }
/** Miles con punto a partir de cinco cifras, como se escribe en español. */
export const whole = (n: number) => { const s = String(Math.round(n)); return s.length > 4 ? s.replace(/\B(?=(\d{3})+$)/g, '.') : s }
export const missionView = (c: Ctx, m: Mission) => ({ id: m.id, title: m.title, detail: m.detail, done: m.done, xp: m.xp, now: m.now, need: m.need, action: m.manual && !m.done ? confirmLabel(m.id) : null, track: m.manual ? tracking(c.db.checks, m.id, c.env.today) : null })
export const recordView = (c: Ctx, list: PersonalRecord[]) => {
  const map = mapFor(c), unit = c.db.profile[0].unit
  return list.map((r) => {
    const ex = map.get(r.exerciseId), secs = ex?.metric === 'segundos', n = (x: number) => (secs ? fmtDone(x, ex) : `${x} reps`)
    return { name: r.name, detail: `${fmtShort(r.date)} · antes ${r.kind === 'peso' ? fmtWeight(Number(r.previous), unit) : n(Number(r.previous))}`, value: `${r.weightKg > 0 ? `${fmtWeight(r.weightKg, unit, ex)}${ex?.loadType === 'asistida' ? ' de ayuda' : ''} × ` : ''}${n(r.reps)}` }
  })
}

export interface Outcome { changes?: Changes; result?: unknown; notices?: string[] }

const noticeText = (n: Notice) => (n.kind === 'xp' ? `${n.title}: +${n.amount} XP` : n.kind === 'logro' ? `Logro: ${n.title}` : n.kind === 'nivel' ? `Has subido al nivel ${n.level}` : `Nuevo rango: ${n.rank}`)
/** Añade a los cambios las recompensas que provocan. */
export function rewarded(c: Ctx, changes: Changes, result?: unknown): Outcome {
  const r = computeRewards(snapshot(apply(c.db, changes)), c.env)
  const put = { ...changes.put } as Record<string, Rec[]>
  for (const [t, list] of [['xp', r.events], ['achievements', r.achievements], ['goals', r.goals]] as [string, Rec[]][]) if (list.length) put[t] = [...(put[t] ?? []).filter((x) => !list.some((y) => y.id === x.id)), ...list]
  return { changes: { ...changes, put: put as Changes['put'] }, result, notices: r.notices.map(noticeText) }
}
