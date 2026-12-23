/** Plan, propuesta, calendario y evaluación mensual. */
import type { Exercise, PlanDay, PlanItem, Program, Scheduled, Session } from '@hunter/core/domain/schemas'
import { DAY_NAMES, DAY_SHORT, changeLabel, conflictLabel, muscleLabel, phaseLabel, verdictLabel } from '@hunter/core/domain/labels'
import { needsOf } from '@hunter/core/data/equipment'
import { inventoryOf, loadSpec, missingGear, needNames } from '@hunter/core/arsenal/inventory'
import { finished } from '@hunter/core/adaptation/performance'
import { addDays, diffDays, fmtDay, fmtMonth, fmtShort, isValidISO, mondayOf, parse, toISO, weekday } from '@hunter/core/lib/dates'
import { fmtWeight, toUnit } from '@hunter/core/lib/units'
import * as Plan from '@hunter/core/rules/plan'
import type { ItemForm } from '@hunter/core/rules/plan'
import { agenda, currentWeek, cycleEnd, cycleFinished, programSessions, slotState } from '@hunter/core/training/schedule'
import { alternatives, conflicts } from '@hunter/core/training/selection'
import { activeOf, dayView, gearNames, gymFit, mapFor, plural, proposalOf, recordView, rewarded, stateLabel, whole, type Outcome } from './shared'
import { exercisesOf, find, inventory, snapshot, world, type Ctx } from './state'

type At = { programId: string; dayId: string; itemId: string }
const GONE = 'Ese plan ya no existe.'
/** Solo se editan el plan activo y la propuesta: lo terminado es historial. */
const editable = (c: Ctx, id: string) => { const p = find(c.db.programs, id, GONE); if (p.status !== 'activo' && p.status !== 'propuesto') throw new Error('Ese plan ya ha terminado y no se puede cambiar.'); return p }
const dayOf = (p: Program, id: string): PlanDay => find(p.days, id, 'Ese día ya no está en el plan.')
const itemOf = (d: PlanDay, id: string): PlanItem => find(d.items, id, 'Ese ejercicio ya no está en el plan.')
const save = (p: Program): Outcome => ({ changes: { put: { programs: [p] } } })
function locate(c: Ctx, i: At) { const p = editable(c, i.programId), day = dayOf(p, i.dayId), item = itemOf(day, i.itemId), ex = mapFor(c).get(item.exerciseId); return { p, day, item, ex, name: ex?.name ?? 'Ejercicio', unit: unitFor(c, p, ex) } }
/** Los pesos se editan en la unidad que marca el equipo. */
const unitFor = (c: Ctx, p: Program, ex?: Exercise) => { const me = c.db.profile[0].unit, gym = c.db.gyms.find((g) => g.id === p.gymId); return ex ? loadSpec(ex, me, gym ? inventoryOf(gym) : inventory(c.db)).unit : me }
const slotOf = (c: Ctx, i: { programId: string; slotId: string }) => {
  const p = find(c.db.programs, i.programId, GONE), s = find(p.schedule, i.slotId, 'Ese día ya no está en el plan.')
  if (p.status !== 'activo') throw new Error('Ese plan ya ha terminado y no se puede cambiar.')
  if (['completada', 'parcial', 'activa'].includes(slotState(s, programSessions(p, c.db.sessions), c.env.today))) throw new Error('Esa sesión ya está hecha o en curso.')
  return { p, s }
}
const weeksOf = (p: Program) => p.phases.map((f) => ({ id: `${f.week}`, name: `Sem. ${f.week}`, detail: phaseLabel[f.phase] }))

export const planningViews = {
  proposal: (c: Ctx) => {
    const p = proposalOf(c), { today } = c.env, active = activeOf(c)
    if (!p) return null
    const start = c.db.sessions.some((x) => x.date === today && x.status !== 'activa') ? addDays(today, 1) : today, day = (n: number) => { const iso = addDays(today, n); return { iso, name: n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : fmtDay(iso) } }
    const real = p.changes.filter((x) => x.patch || x.phasePatch || x.type === 'estructura')
    return {
      id: p.id, name: p.name, sub: `${p.goalText}. ${plural(p.days.length, 'sesión', 'sesiones')} por semana durante 4 semanas.${p.gymName ? ` ${p.gymName}.` : ''}`, fit: gymFit(c, p), warnings: p.warnings, active: !!active,
      changes: real.map((x) => ({ id: x.id, title: x.summary, detail: x.reason, type: changeLabel[x.type], accepted: x.accepted, fixed: x.type === 'estructura' || !p.baseDays })), evaluated: p.changes.length > 0, open: !!p.baseDays && real.some((x) => x.type !== 'estructura'),
      keep: p.changes.filter((x) => !real.includes(x)).map((x) => ({ title: x.summary, detail: x.reason })), reportId: c.db.reports.find((r) => r.programId === p.previousId)?.id ?? null,
      phases: p.phases.map((f) => ({ title: `Semana ${f.week}: ${phaseLabel[f.phase]}`, detail: `${f.description} Deja unas ${f.rir} repeticiones en reserva.` })), days: p.days.map((d) => dayView(c, p, d)), targets: p.targets, recovery: p.recovery,
      start, starts: Array.from({ length: 61 }, (_, n) => day(n)).filter((d) => d.iso >= start).map((d) => ({ ...d, end: fmtDay(addDays(d.iso, p.weeks * 7 - 1)).toLowerCase() })),
      replaces: active ? `«${active.name}» pasará al historial con todos sus registros.${c.db.reports.some((r) => r.programId === active.id) ? '' : ' Todavía no has evaluado ese ciclo: puedes hacerlo antes para que el nuevo plan use tus resultados.'}` : null,
    }
  },
  plan: (c: Ctx, i: { week?: number }) => {
    const p = activeOf(c), { today } = c.env
    if (!p) return null
    const now = currentWeek(p, today), week = p.phases.some((f) => f.week === i.week) ? i.week! : now, phase = p.phases.find((f) => f.week === week), own = programSessions(p, c.db.sessions), report = c.db.reports.find((r) => r.programId === p.id)
    return {
      id: p.id, name: p.name, sub: `${p.goalText}. Del ${fmtShort(p.startDate)} al ${fmtShort(cycleEnd(p))}.${p.gymName ? ` ${p.gymName}.` : ''}`, week: `${week}`, now: `${now}`, weeks: weeksOf(p),
      detail: phase ? `${phase.description} Deja unas ${phase.rir} repeticiones en reserva (RIR ${phase.rir}).` : '', fit: gymFit(c, p),
      schedule: p.schedule.filter((s) => s.week === week).map((s) => { const state = slotState(s, own, today); return { date: fmtDay(s.date), name: p.days.find((d) => d.id === s.dayId)?.name ?? '', state: stateLabel(state), done: ['completada', 'parcial'].includes(state) } }),
      days: p.days.map((d) => dayView(c, p, d, phase)), done: own.filter(finished).length, total: p.schedule.filter((s) => s.skipped !== 'salud').length,
      ended: cycleFinished(p, c.db.sessions, today), early: Plan.earlyText(p), reportId: report?.id ?? null,
      edits: [...p.edits].reverse().map((e) => ({ title: e.text, detail: `${fmtShort(toISO(new Date(e.at)))} · ${e.source === 'usuario' ? 'Por ti' : 'Por el sistema'}` })),
    }
  },
  /** Casillas para editar un ejercicio del plan o de la propuesta. null si ya no está. */
  planItem: (c: Ctx, i: At) => {
    const p = c.db.programs.find((x) => x.id === i.programId), day = p?.days.find((x) => x.id === i.dayId), at = day?.items.findIndex((x) => x.id === i.itemId) ?? -1
    if (!p || !day || at < 0) return null
    const { item, ex, name, unit } = locate(c, i), secs = ex?.metric === 'segundos'
    return {
      name, exerciseId: item.exerciseId, form: Plan.itemForm(item, unit), weight: `${ex?.loadType === 'asistida' ? 'Ayuda' : 'Peso'} (${unit}${ex?.perHand ? ' por mano' : ''})`, min: secs ? 'Segundos mín.' : 'Reps mín.', max: secs ? 'Segundos máx.' : 'Reps máx.',
      first: at === 0, last: at === day.items.length - 1, only: day.items.length === 1,
    }
  },
  /** Ejercicios para añadir a un día del plan o para cambiar uno, con lo que impide usarlos. */
  pick: (c: Ctx, i: { programId: string; dayId: string; itemId?: string }) => {
    const p = editable(c, i.programId), day = dayOf(p, i.dayId), me = c.db.profile[0], inv = inventory(c.db), all = exercisesOf(c.db), used = day.items.map((x) => x.exerciseId), names = gearNames(c), old = i.itemId && all.find((e) => e.id === itemOf(day, i.itemId!).exerciseId)
    const card = (e: Exercise) => ({ id: e.id, name: e.name, sub: `${muscleLabel[e.primary]} · ${needNames(needsOf(e), names).join(', ') || 'Peso corporal'}`, warn: conflicts(e, me, inv).map((x) => (x === 'equipo' ? `Falta: ${missingGear(e, inv, names).join(', ')}` : conflictLabel[x])).join('. ') })
    return { suggested: old ? alternatives(old, all, me, inv, used).slice(0, 6).map(card) : [], list: all.filter((e) => !used.includes(e.id)).map(card) }
  },
  /** Un mes completo con lo previsto y lo hecho cada día. */
  calendar: (c: Ctx, i: { month?: string }) => {
    const { today } = c.env, { programs, sessions, reports } = c.db, month = `${(i.month && isValidISO(i.month) ? i.month : today).slice(0, 7)}-01`, d = parse(month), shift = (n: number) => toISO(new Date(d.getFullYear(), d.getMonth() + n, 1, 12))
    const active = activeOf(c), evalDay = active && addDays(cycleEnd(active), 1), start = mondayOf(month), size = Math.ceil((weekday(month) + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7) * 7
    const cell = (iso: string) => {
      const { slots, extra } = agenda(programs, sessions, today, iso), evaluation = iso === evalDay || reports.some((r) => toISO(new Date(r.createdAt)) === iso)
      const items = [...slots.map(({ program: p, slot: s, state }) => {
        const ses = sessions.find((x) => x.scheduledId === s.id && x.programId === p.id && !x.excluded), free = !ses && p.status === 'activo'
        return { programId: p.id, slotId: s.id, name: p.days.find((x) => x.id === s.dayId)?.name ?? '', state, label: `${stateLabel(state)}${s.skipped === 'salud' ? ' por salud o recuperación' : ''}`, note: ses && ses.date !== s.date ? `Hecha el ${fmtDay(ses.date).toLowerCase()}` : '', sessionId: ses?.id ?? null, live: ses?.status === 'activa', start: free && !s.skipped, recover: free && !!s.skipped }
      }), ...extra.map((s: Session) => ({ programId: s.programId, slotId: '', name: s.dayName, state: s.status, label: 'Hecha este día', note: '', sessionId: s.id, live: false, start: false, recover: false }))]
      return {
        iso, day: parse(iso).getDate(), out: iso.slice(0, 7) !== month.slice(0, 7), today: iso === today, title: fmtDay(iso), evaluation, items,
        text: iso === evalDay ? 'Toca la evaluación mensual: el sistema analizará tu ciclo y propondrá el siguiente.' : items.length ? '' : 'Día de descanso.',
        label: [fmtDay(iso), ...items.map((x) => x.label), ...(items.length ? [] : ['Descanso']), ...(evaluation ? ['Evaluación'] : [])].join(', '),
      }
    }
    const name = fmtMonth(month)
    return {
      month, title: name[0].toUpperCase() + name.slice(1), prev: shift(-1), next: shift(1), today, letters: DAY_SHORT, cells: Array.from({ length: size }, (_, n) => cell(addDays(start, n))),
      moves: active && today <= cycleEnd(active) ? Array.from({ length: diffDays(today, cycleEnd(active)) + 1 }, (_, n) => addDays(today, n)).map((iso) => ({ id: iso, name: iso === today ? 'Hoy' : fmtDay(iso), detail: active.schedule.some((s) => s.date === iso) ? 'Ya hay otra sesión' : '' })) : [],
      week: active ? { count: active.days.length, days: DAY_NAMES, chosen: c.db.profile[0].trainingDays } : null,
    }
  },
  report: (c: Ctx, i: { reportId: string }) => {
    const r = find(c.db.reports, i.reportId, 'Ese informe ya no existe.'), { unit } = c.db.profile[0], muscles = (Object.entries(r.muscleSets) as [keyof typeof muscleLabel, number][]).sort((a, b) => b[1] - a[1]), top = muscles[0]?.[1] ?? 1
    const did = (w: number | null, x: number[]) => (x.length ? `${w ? `${fmtWeight(w, unit)} × ` : ''}${x.join(', ')}` : '–'), extra = [r.partial && plural(r.partial, 'parcial', 'parciales'), r.excused && `${r.excused} por salud`].filter(Boolean).join(', ')
    return {
      sub: `${r.programName}, del ${fmtShort(r.from)} al ${fmtShort(r.to)}`, pending: proposalOf(c)?.previousId === r.programId,
      stats: [['Cumplimiento', `${Math.round(r.compliance * 100)} %`, ''], ['Sesiones', `${r.completed + r.partial} de ${r.planned}`, extra], ['Tiempo', `${Math.round(r.minutes)} min`, ''], ['Volumen', `${whole(toUnit(r.volumeKg, unit))} ${unit}`, '']],
      fatigue: r.fatigue ? `Señales de fatiga. ${r.fatigueReasons.join(' ')}` : null, highlights: r.highlights, attention: r.attention, recommendations: r.recommendations,
      muscles: muscles.map(([m, n]) => ({ name: muscleLabel[m], value: `${n}`, now: n, need: top })),
      analyses: r.analyses.map((a) => ({ name: a.name, first: did(a.firstWeightKg, a.firstReps), last: did(a.lastWeightKg, a.lastReps), verdict: verdictLabel[a.verdict][0], tone: verdictLabel[a.verdict][1], comments: a.comments })), records: recordView(c, r.records),
    }
  },
  /** Próximos días con entrenamiento pendiente, para los recordatorios. */
  reminders: (c: Ctx) => {
    const p = activeOf(c), s = c.db.settings[0], { today } = c.env
    if (!p || !s?.reminders) return null
    const own = programSessions(p, c.db.sessions)
    return {
      time: s.reminderTime,
      days: p.schedule.filter((x) => x.date >= today && ['hoy', 'pendiente'].includes(slotState(x, own, today))).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3).map((x) => ({ date: x.date, text: `Hoy toca ${p.days.find((d) => d.id === x.dayId)?.name}. Si necesitas descansar, puedes moverla.` })),
    }
  },
}

export const planningActions = {
  /** Informe del ciclo y propuesta siguiente. El plan activo no cambia hasta aprobarla. */
  evaluate: (c: Ctx, i: { programId: string }): Outcome => {
    const { report, next } = Plan.evaluate(snapshot(c.db), i.programId, inventory(c.db), c.env)
    return rewarded(c, { remove: { programs: c.db.programs.filter((p) => p.status === 'propuesto').map((p) => p.id) }, put: { reports: [report], programs: [next] } }, { reportId: report.id })
  },
  toggleChange: (c: Ctx, i: { programId: string; changeId: string; accepted: boolean }): Outcome => {
    const p = editable(c, i.programId), x = find(p.changes, i.changeId, 'Ese cambio ya no está en la propuesta.')
    if (p.status !== 'propuesto' || !p.baseDays || x.type === 'estructura') throw new Error('Ese cambio ya está fijado.')
    return save(Plan.toggleChange(p, i.changeId, i.accepted, exercisesOf(c.db), c.env))
  },
  saveItem: (c: Ctx, i: At & { form: ItemForm }): Outcome => {
    const { p, item, name, unit } = locate(c, i), r = Plan.readItem(item, i.form, unit, name)
    return r ? save(Plan.updateItem(p, i.dayId, i.itemId, r.patch, r.text, exercisesOf(c.db), c.env)) : {}
  },
  removeItem: (c: Ctx, i: At): Outcome => {
    const { p, day, name } = locate(c, i)
    if (day.items.length === 1) throw new Error('Un día no puede quedarse sin ejercicios. Cámbialo por otro.')
    return save(Plan.removeItem(p, i.dayId, i.itemId, name, exercisesOf(c.db), c.env))
  },
  moveItem: (c: Ctx, i: At & { dir: -1 | 1 }): Outcome => { const { p, name } = locate(c, i); return save(Plan.moveItem(p, i.dayId, i.itemId, i.dir < 0 ? -1 : 1, name, exercisesOf(c.db), c.env)) },
  /** Añade un ejercicio al día o, con `itemId`, cambia ese por otro. */
  putItem: (c: Ctx, i: { programId: string; dayId: string; itemId?: string; exerciseId: string }): Outcome => {
    const p = editable(c, i.programId), day = dayOf(p, i.dayId), ex = find(exercisesOf(c.db), i.exerciseId, 'Ese ejercicio ya no está en el catálogo.')
    if (day.items.some((x) => x.exerciseId === ex.id)) throw new Error('Ese ejercicio ya está en este día.')
    if (!i.itemId) return save(Plan.addItem(p, day.id, ex, world(c)))
    const { item, name } = locate(c, { ...i, itemId: i.itemId })
    return save(Plan.swapItem(p, day.id, item, ex, name, world(c)))
  },
  moveSlot: (c: Ctx, i: { programId: string; slotId: string; date: string }): Outcome => {
    const { p } = slotOf(c, i)
    if (!isValidISO(i.date) || i.date < c.env.today || i.date > cycleEnd(p)) throw new Error('Elige un día entre hoy y el final del ciclo.')
    return save(Plan.moveSlot(p, i.slotId, i.date, exercisesOf(c.db), c.env))
  },
  /** Omite una sesión, o la recupera si no se indica motivo. */
  skipSlot: (c: Ctx, i: { programId: string; slotId: string; reason?: Scheduled['skipped'] | null }): Outcome => { const { p } = slotOf(c, i); return rewarded(c, { put: { programs: [Plan.skipSlot(p, i.slotId, i.reason ?? undefined, exercisesOf(c.db), c.env)] } }) },
  weekdays: (c: Ctx, i: { days: number[] }): Outcome => {
    const p = activeOf(c)
    if (!p) throw new Error('No tienes ningún plan activo.')
    if (!i.days.length || i.days.some((d) => !DAY_NAMES[d])) throw new Error('Elige al menos un día.')
    return save(Plan.changeWeekdays(p, c.db.sessions, i.days, exercisesOf(c.db), c.env))
  },
}
