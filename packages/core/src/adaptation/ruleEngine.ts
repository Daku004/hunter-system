/** Motor de adaptación mensual por reglas. Umbrales documentados en docs/ADAPTACION.md. */
import type { Analysis, Exercise, Muscle, PlanChange, PlanDay, PlanItem, Program, Report, WeekPhase } from '@hunter/core/domain/schemas'
import { muscleLabel } from '@hunter/core/domain/labels'
import { floorToStep, fmtWeight, needsWeight, type Unit } from '@hunter/core/lib/units'
import { canDo, fitLoad, loadSpec, missingGear, type Inventory } from '@hunter/core/arsenal/inventory'
import { estimateWeight, isLower } from '@hunter/core/training/load'
import { alternatives, isAllowed, stressSum } from '@hunter/core/training/selection'
import { dose, focusOf, generateProgram, phasesFor, programName, recoveryFor, targetsFor } from '@hunter/core/training/generator'
import { buildSchedule, cycleEnd, pickDays, programSessions } from '@hunter/core/training/schedule'
import { comparable, doneSets, entryVolume, machineBound, findRecords, inOrder, finished, onePerSlot, knownWeights, performances, type Performance } from './performance'
import type { AdaptationEngine, CycleContext } from './types'

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const pct = (x: number) => `${Math.round(x * 100)} %`

/** Dos sesiones seguidas con todas las series en el tope del rango, misma carga o mayor, y margen de esfuerzo. */
export function isReady(perf: Performance[]): boolean {
  const last = perf.filter((p) => p.phase !== 'recuperacion').slice(-2)
  return last.length === 2 && last.every((p) => p.allHit && (p.avgRir == null || p.avgRir >= 1) && p.entry.discomfort === 'ninguna')
    && last[1].rank >= last[0].rank - 0.01
}
/** Subida conservadora: un salto del equipo; en pierna pesada hasta 5 % sin pasar de 5 kg. */
export function nextLoad(kg: number, ex: Exercise, unit: Unit, inv?: Inventory): number {
  const { step } = loadSpec(ex, unit, inv)
  const inc = isLower(ex) && kg >= 60 ? Math.max(step, Math.min(floorToStep(kg * 0.05, step), 5)) : step
  return kg + inc
}
/** ¿El equipo configurado llega a ese peso? */
const reaches = (kg: number, ex: Exercise, unit: Unit, inv: Inventory) => { const { max } = loadSpec(ex, unit, inv); return max == null || kg <= max + 0.01 }

export function analyzeExercise(ex: Exercise | undefined, id: string, all: Performance[], comments: string[], unit: Unit): Analysis {
  const perf = all.filter((p) => p.phase !== 'recuperacion')
  const first = perf[0], last = perf.at(-1)
  const w = (kg: number) => (kg > 0 ? `${fmtWeight(kg, unit, ex)}${ex?.loadType === 'asistida' ? ' de ayuda' : ''}` : 'sin carga externa')
  const base = {
    exerciseId: id, name: ex?.name ?? id, sessions: all.length, firstWeightKg: first?.topKg ?? null, lastWeightKg: last?.topKg ?? null,
    firstReps: first?.reps ?? [], lastReps: last?.reps ?? [], avgRir: mean(perf.flatMap((p) => (p.avgRir == null ? [] : [p.avgRir]))), comments,
  }
  const done = (verdict: Analysis['verdict'], detail: string): Analysis => ({ ...base, verdict, detail })
  const pain = all.filter((p) => p.entry.discomfort === 'dolor').length, mild = all.filter((p) => p.entry.discomfort === 'leve').length
  if (pain || mild >= 2) return done('molestia', pain ? `Registraste dolor en ${pain} ${pain === 1 ? 'sesión' : 'sesiones'}.` : `Registraste molestias leves en ${mild} sesiones.`)
  if (perf.length < 2) return done('datos-insuficientes', `Solo hay ${perf.length} ${perf.length === 1 ? 'sesión comparable' : 'sesiones comparables'}; hacen falta al menos 2.`)
  if (isReady(perf)) return done('listo-para-subir', `Dos sesiones seguidas con ${last!.reps.join(', ')} y ${w(last!.topKg)}, en el tope del rango.`)
  const recent = perf.slice(-3)
  if (recent.filter((p) => p.belowMin || p.setsMissing).length >= 2)
    return done('dificultad', recent.filter((p) => p.belowMin).length >= 2 ? `En las últimas sesiones no alcanzaste el mínimo de ${last!.entry.target.repMin} repeticiones de media.` : 'En las últimas sesiones quedaron series sin completar.')
  const avgF = mean(first!.reps)!, avgL = mean(last!.reps)!
  const better = last!.rank > first!.rank + 0.01 ? last!.e1rm >= first!.e1rm * 0.99 : Math.abs(last!.rank - first!.rank) <= 0.01 && avgL >= avgF + 0.5
  if (better) return done('progresa', `De ${first!.reps.join(', ')} con ${w(first!.topKg)} a ${last!.reps.join(', ')} con ${w(last!.topKg)}.`)
  if (perf.length >= 3) return done('estancado', `Sin mejora entre la primera y la última de ${perf.length} sesiones con ${w(last!.topKg)}.`)
  return done('estable', 'Rendimiento estable, todavía con pocas sesiones para ver una tendencia.')
}

export function applyChanges(days: PlanDay[], phases: WeekPhase[], changes: PlanChange[], exercises: Exercise[]): { days: PlanDay[]; phases: WeekPhase[] } {
  const map = new Map(exercises.map((e) => [e.id, e]))
  const on = changes.filter((c) => c.accepted)
  return {
    days: days.map((d) => {
      const items = d.items.map((i) => on.filter((c) => c.itemId === i.id && c.patch).reduce<PlanItem>((acc, c) => ({ ...acc, ...c.patch }), i))
      return { ...d, items, focus: focusOf(items, map) }
    }),
    phases: phases.map((ph) => on.find((c) => c.phasePatch?.week === ph.week)?.phasePatch ?? ph),
  }
}

export class RuleEngine implements AdaptationEngine {
  readonly name = 'Reglas locales v1'

  analyze({ program, sessions, exercises, profile, today, inventory, env }: CycleContext): Report {
    const map = new Map(exercises.map((e) => [e.id, e]))
    const own = programSessions(program, inOrder(sessions)).filter(finished)
    // Si el ciclo se cierra antes de tiempo solo cuentan las sesiones que ya tocaban.
    const counted = program.schedule.filter((s) => s.date <= today || s.skipped || own.some((o) => o.scheduledId === s.id))
    const excused = counted.filter((s) => s.skipped === 'salud' && !own.some((o) => o.scheduledId === s.id)).length
    const planned = counted.length
    const once = onePerSlot(own), completed = once.filter((s) => s.status === 'completada').length, partial = once.filter((s) => s.status === 'parcial').length
    const due = Math.max(0, planned - excused)
    const compliance = due ? Math.min(1, (completed + partial * 0.5) / due) : 0

    const ids = new Set<string>([...program.days.flatMap((d) => d.items.map((i) => i.exerciseId)), ...own.flatMap((s) => s.entries.map((e) => e.exerciseId))])
    const analyses = [...ids].map((id) => {
      const comments = own.flatMap((s) => s.entries.filter((e) => e.exerciseId === id && e.notes.trim()).map((e) => e.notes.trim()))
      const a = analyzeExercise(map.get(id), id, performances(id, comparable(own, map.get(id), inventory.gymId), map.get(id)), comments, map.has(id) ? loadSpec(map.get(id)!, profile.unit, inventory).unit : profile.unit)
      // Una molestia cuenta aunque no se llegara a completar ninguna serie.
      const hurt = own.flatMap((s) => s.entries).filter((e) => e.exerciseId === id && e.discomfort === 'dolor' && !doneSets(e).length).length
      return hurt && a.verdict !== 'molestia' ? { ...a, verdict: 'molestia' as const, detail: 'Tuviste que parar por dolor.' } : a
    })

    const muscleSets: Partial<Record<Muscle, number>> = {}
    let volumeKg = 0
    for (const s of own) for (const e of s.entries) {
      const ex = map.get(e.exerciseId)
      volumeKg += entryVolume(e, ex)
      if (ex) muscleSets[ex.primary] = (muscleSets[ex.primary] ?? 0) + doneSets(e).length
    }
    const records = findRecords(inOrder(sessions).filter(finished), map).filter((r) => own.some((s) => s.date === r.date))
    const avgRecovery = mean(own.flatMap((s) => (s.recovery ? [s.recovery] : [])))
    const rirs = own.filter((s) => s.phase !== 'recuperacion').flatMap((s) => s.entries).flatMap((e) => doneSets(e)).flatMap((s) => (s.rir != null ? [s.rir] : s.rpe != null ? [10 - s.rpe] : []))
    const fatigueReasons: string[] = []
    if (avgRecovery != null && own.filter((s) => s.recovery).length >= 2 && avgRecovery <= 2.5) fatigueReasons.push(`Recuperación media de ${avgRecovery.toFixed(1).replace('.', ',')} sobre 5.`)
    if (rirs.length >= 12 && mean(rirs)! < 0.5) fatigueReasons.push('Casi todas las series registradas llegaron al fallo.')
    if (own.length >= 4 && partial / own.length >= 0.4) fatigueReasons.push(`${partial} de ${own.length} sesiones quedaron incompletas.`)
    if (analyses.filter((a) => a.verdict === 'dificultad').length >= 3) fatigueReasons.push('Varios ejercicios bajaron de rendimiento a la vez.')
    const fatigue = fatigueReasons.length > 0

    const names = (v: Analysis['verdict'][]) => analyses.filter((a) => v.includes(a.verdict))
    const highlights = [
      ...names(['listo-para-subir', 'progresa']).map((a) => `${a.name}: ${a.detail}`),
      ...(records.length ? [`${records.length} ${records.length === 1 ? 'récord personal' : 'récords personales'} este ciclo.`] : []),
      ...(compliance >= 0.8 ? [`Cumplimiento del ${pct(compliance)}.`] : []),
    ]
    const attention = names(['molestia', 'dificultad', 'estancado']).map((a) => `${a.name}: ${a.detail}`)
    const recommendations: string[] = []
    if (!own.length) recommendations.push('No hay sesiones registradas. El sistema no puede evaluar tu progreso y mantendrá el plan sin subir nada.')
    if (names(['molestia']).length) recommendations.push('Evita los ejercicios que causaron dolor. Si continúa o empeora, consulta con un profesional sanitario.')
    if (fatigue) recommendations.push('Empieza el próximo ciclo con una semana más ligera.')
    if (own.length && compliance < 0.6) recommendations.push('Completaste menos sesiones de las previstas. Valora reducir días o duración en tu perfil: un plan que cabe en tu semana rinde más.')
    if (own.length && !own.some((s) => s.recovery)) recommendations.push('Indica tu recuperación al terminar cada sesión: ayuda a detectar fatiga a tiempo.')
    if (own.length && !rirs.length) recommendations.push('Registrar el RIR de alguna serie permite ajustar mejor las cargas.')
    if (!recommendations.length) recommendations.push('Mantén la constancia y la técnica. Los cambios propuestos son pequeños a propósito.')

    const end = cycleEnd(program)
    return {
      id: `r-${program.id}`, programId: program.id, cycle: program.cycle, programName: program.name, createdAt: env.now,
      from: program.startDate, to: today < end ? today : end, planned, completed, partial, excused, compliance,
      minutes: Math.round(own.reduce((a, s) => a + ((s.finishedAt ?? s.startedAt) - s.startedAt) / 60000, 0)), volumeKg,
      muscleSets, analyses, records, avgRecovery, fatigue, fatigueReasons, highlights, attention, recommendations,
    }
  }

  propose({ profile: p, program, sessions, exercises, previousReport, today, inventory: inv, env }: CycleContext, report: Report): Program {
    const map = new Map(exercises.map((e) => [e.id, e]))
    const known = knownWeights(sessions, map, inv.gymId)
    const own = programSessions(program, inOrder(sessions)).filter(finished)
    const start = today
    const cap = p.experience === 'principiante' ? 4 : 6
    const wantedDays = Math.min(p.trainingDays.length, cap)
    const restructure = wantedDays !== program.days.length || p.goals[0] !== program.goal
    const draft = generateProgram({ profile: p, exercises, inventory: inv, env, startDate: start, cycle: program.cycle + 1, previousId: program.id, knownWeights: known })
    const changes: PlanChange[] = []
    const push = (c: Omit<PlanChange, 'id' | 'accepted'>) => changes.push({ ...c, id: env.id('c-'), accepted: true })

    // 1. Base: el plan anterior con las cargas reales más recientes (o uno nuevo si cambió la estructura).
    const baseDays: PlanDay[] = restructure ? draft.days : program.days.map((d) => ({
      ...d, items: d.items.map((i) => {
        const w = known.get(i.exerciseId)
        const nid = env.id('i-')
        // Los kilos de una máquina de otro gimnasio no sirven aquí: se calibra de nuevo.
        if (!w && program.gymId && inv.gymId && program.gymId !== inv.gymId && machineBound(map.get(i.exerciseId)) && i.weightKg != null) return { ...i, id: nid, weightKg: null, weightSource: 'por-calibrar' as const }
        return w && i.weightSource !== 'manual' ? { ...i, id: nid, weightKg: w, weightSource: 'historial' as const } : { ...i, id: nid }
      }),
    }))
    if (restructure) push({ type: 'estructura', summary: 'Nueva distribución semanal', reason: p.goals[0] !== program.goal ? 'Cambiaste tu objetivo principal, así que el plan se reorganiza conservando tus cargas conocidas.' : `Ahora entrenas ${wantedDays} días por semana en lugar de ${program.days.length}.` })
    const basePhases = phasesFor(p)

    // 2. Fatiga: se bloquean las subidas y se propone empezar más ligero.
    if (report.fatigue) push({
      type: 'descarga', summary: 'Semana 1 de recuperación', reason: report.fatigueReasons.join(' '),
      phasePatch: { week: 1, phase: 'recuperacion', rir: 4, setDelta: -1, loadFactor: 0.9, description: 'Semana ligera propuesta por la fatiga registrada en el ciclo anterior.' },
    })
    const lowData = report.compliance < 0.5
    const block = report.fatigue ? 'hay señales de fatiga' : lowData ? 'el cumplimiento fue inferior al 50 %' : ''

    // 3. Una sola variable por ejercicio.
    let setAdds = 0
    const inPlan = new Set(baseDays.flatMap((d) => d.items.map((i) => i.exerciseId)))
    const swapped = new Map<string, Exercise>()
    for (const day of baseDays) for (const item of day.items) {
      const ex = map.get(item.exerciseId)
      const a = report.analyses.find((x) => x.exerciseId === item.exerciseId)
      const name = ex?.name ?? item.exerciseId
      const add = (c: Omit<PlanChange, 'id' | 'accepted' | 'itemId' | 'exerciseId'>) => push({ ...c, itemId: item.id, exerciseId: item.exerciseId })
      const swap = (to: Exercise, reason: string) => {
        swapped.set(item.exerciseId, to); inPlan.add(to.id)
        const d = dose(to, p.goals[0], item.role, p)
        const w = known.get(to.id) ?? estimateWeight(to, p, d.repMax, inv)
        add({ type: 'ejercicio', summary: `${name} → ${to.name}`, reason, patch: { exerciseId: to.id, repMin: d.repMin, repMax: d.repMax, weightKg: w, weightSource: known.has(to.id) ? 'historial' : w != null ? 'estimado' : 'por-calibrar', note: '' } })
      }
      const alt = (gentler = false) => {
        if (!ex) return undefined
        const done = swapped.get(ex.id)
        if (done) return done
        const list = alternatives(ex, exercises, p, inv, [...inPlan], 2)
        return gentler ? [...list].sort((x, y) => stressSum(x) - stressSum(y)).find((x) => stressSum(x) < stressSum(ex)) : list[0]
      }
      if (!ex) continue
      if (!isAllowed(ex, p, inv)) {
        const to = alt()
        const why = canDo(ex, inv) ? 'Ya no encaja con las limitaciones o los ejercicios a evitar de tu perfil.' : `En «${inv.gymName}» falta: ${missingGear(ex, inv).join(', ')}.`
        if (to) swap(to, why)
        else add({ type: 'mantener', summary: `${name}: sin alternativa disponible`, reason: `${why} No hay un ejercicio equivalente con el equipo de tu inventario. Elimínalo, añade equipo en el Arsenal o crea un ejercicio propio antes de aprobar.` })
        continue
      }
      // Preferencia mostrada con hechos: lo sustituyó dos veces por el mismo ejercicio.
      const reps = own.flatMap((s) => s.entries).filter((e) => e.replacedId === item.exerciseId).map((e) => e.exerciseId)
      const fav = reps.find((id) => reps.filter((x) => x === id).length >= 2)
      const favEx = fav ? map.get(fav) : undefined
      if (favEx && isAllowed(favEx, p, inv) && !day.items.some((i) => i.exerciseId === favEx.id)) { swap(favEx, 'Lo sustituiste por este ejercicio en al menos dos sesiones.'); continue }
      if (!a) continue

      if (a.verdict === 'molestia') {
        const to = alt(true)
        if (to) swap(to, `${a.detail} Se propone una opción que carga menos las articulaciones. No sigas con un ejercicio que duele.`)
        else add({ type: 'series', summary: `${name}: reducir a ${Math.max(1, item.sets - 1)} series y bajar carga`, reason: `${a.detail} No hay una alternativa más suave con tu equipo. Si el dolor sigue, elimínalo y consulta con un profesional.`, patch: { sets: Math.max(1, item.sets - 1), ...(item.weightKg && ex.loadType !== 'asistida' ? { weightKg: fitLoad(item.weightKg * 0.8, loadSpec(ex, p.unit, inv)) } : {}) } })
        continue
      }
      if (a.verdict === 'listo-para-subir') {
        if (block) { add({ type: 'mantener', summary: `${name}: mantener`, reason: `Rendiste para subir, pero ${block}. Primero toca consolidar.` }); continue }
        const { step } = loadSpec(ex, p.unit, inv)
        const secs = ex.metric === 'segundos'
        const cardio = ex.loadType === 'cardio', maxReps = cardio ? 600 : secs ? 90 : 20
        const bump = cardio ? 60 : secs ? 10 : 2
        if (ex.loadType === 'asistida' && item.weightKg) {
          const to = Math.max(0, item.weightKg - step)
          add({ type: 'carga', summary: `${name}: ayuda de ${fmtWeight(item.weightKg, loadSpec(ex, p.unit, inv).unit)} → ${fmtWeight(to, loadSpec(ex, p.unit, inv).unit)}`, reason: `${a.detail} En esta máquina progresar es usar menos ayuda.`, patch: { weightKg: to, weightSource: 'sistema' } })
          continue
        }
        const heavier = item.weightKg ? nextLoad(item.weightKg, ex, p.unit, inv) : 0, atMax = needsWeight(ex) && !!item.weightKg && !reaches(heavier, ex, p.unit, inv)
        if (needsWeight(ex) && item.weightKg && !atMax && (step / item.weightKg <= 0.1 || item.repMax >= maxReps)) {
          const to = heavier
          add({ type: 'carga', summary: `${name}: ${fmtWeight(item.weightKg, loadSpec(ex, p.unit, inv).unit)} → ${fmtWeight(to, loadSpec(ex, p.unit, inv).unit, ex)}`, reason: `${a.detail}${a.avgRir != null ? ` RIR medio ${a.avgRir.toFixed(1).replace('.', ',')}.` : ''} Se sube un salto y se vuelve a la parte baja del rango.`, patch: { weightKg: to, weightSource: 'sistema' } })
        } else if (item.repMax + bump <= maxReps) {
          add({ type: 'repeticiones', summary: `${name}: ${item.repMin}-${item.repMax} → ${item.repMin + bump}-${item.repMax + bump}${secs ? ' s' : ''}`, reason: `${a.detail} ${atMax ? 'Has llegado al máximo configurado de este equipo, así que suben las repeticiones.' : needsWeight(ex) ? 'El siguiente salto de peso supera el 10 %, así que primero suben las repeticiones.' : 'Sin kilos regulables, la progresión se hace con repeticiones o tiempo.'}`, patch: { repMin: item.repMin + bump, repMax: item.repMax + bump } })
        } else {
          const harder = alternatives(ex, exercises, p, inv, [...inPlan]).find((x) => x.difficulty > ex.difficulty && x.pattern === ex.pattern)
          if (harder) swap(harder, `${a.detail} Ya dominas el tope de repeticiones; toca una variante más exigente.`)
          else add({ type: 'mantener', summary: `${name}: mantener`, reason: 'Estás en el tope del rango y no hay una variante más exigente con tu equipo.' })
        }
        continue
      }
      if (a.verdict === 'dificultad') {
        const { step, max, unit: u } = loadSpec(ex, p.unit, inv)
        const missedReps = performances(ex.id, comparable(own, ex, inv.gymId), ex).slice(-3).filter((x) => x.belowMin).length >= 2
        if (!missedReps && item.sets > 2) add({ type: 'series', summary: `${name}: ${item.sets} → ${item.sets - 1} series`, reason: `${a.detail} Las repeticiones eran correctas, así que se ajusta el volumen y no la carga.`, patch: { sets: item.sets - 1 } })
        else if (ex.loadType === 'asistida' && item.weightKg != null && (max == null || item.weightKg + step <= max + 0.01))
          add({ type: 'carga', summary: `${name}: ayuda de ${fmtWeight(item.weightKg, u)} → ${fmtWeight(item.weightKg + step, u)}`, reason: `${a.detail} Un poco más de ayuda permite volver al rango con buena técnica.`, patch: { weightKg: item.weightKg + step, weightSource: 'sistema' } })
        else if (item.weightKg && needsWeight(ex) && item.weightKg - step > 0 && item.weightKg - step >= (loadSpec(ex, p.unit, inv).min ?? 0)) {
          const to = Math.min(item.weightKg - step, fitLoad(item.weightKg * 0.925, loadSpec(ex, p.unit, inv)))
          add({ type: 'carga', summary: `${name}: ${fmtWeight(item.weightKg, loadSpec(ex, p.unit, inv).unit)} → ${fmtWeight(to, loadSpec(ex, p.unit, inv).unit, ex)}`, reason: `${a.detail} Bajar un poco permite volver al rango con buena técnica.`, patch: { weightKg: to, weightSource: 'sistema' } })
        } else {
          const easier = alternatives(ex, exercises, p, inv, [...inPlan]).find((x) => x.difficulty < ex.difficulty && x.pattern === ex.pattern)
          if (easier) swap(easier, `${a.detail} Se propone una variante más accesible del mismo patrón.`)
          else add({ type: 'repeticiones', summary: `${name}: ${item.repMin}-${item.repMax} → ${Math.max(3, item.repMin - 2)}-${Math.max(5, item.repMax - 2)}`, reason: `${a.detail} Se baja el rango objetivo.`, patch: { repMin: Math.max(3, item.repMin - 2), repMax: Math.max(5, item.repMax - 2) } })
        }
        continue
      }
      if (a.verdict === 'estancado') {
        const again = previousReport?.analyses.find((x) => x.exerciseId === ex.id)?.verdict === 'estancado'
        const to = again && !block ? alt() : undefined
        if (to) swap(to, `${a.detail} Es el segundo ciclo sin avances, así que se cambia el estímulo.`)
        else if (!block && item.sets < 4 && setAdds < 2) { setAdds++; add({ type: 'series', summary: `${name}: ${item.sets} → ${item.sets + 1} series`, reason: `${a.detail} Se añade una serie sin tocar la carga.`, patch: { sets: item.sets + 1 } }) }
        else add({ type: 'mantener', summary: `${name}: mantener`, reason: `${a.detail} ${block ? `Como ${block}, no se añade más trabajo.` : 'Revisa técnica y descansos antes de añadir más trabajo.'}` })
        continue
      }
      add({ type: 'mantener', summary: `${name}: mantener`, reason: a.verdict === 'progresa' ? `${a.detail} La carga actual sigue funcionando.` : a.detail })
    }

    const applied = applyChanges(baseDays, basePhases, changes, exercises)
    const now = env.now
    const focus = [...new Set(p.priorityMuscles)].map((m) => muscleLabel[m].toLowerCase())
    return {
      ...draft, name: programName(p.goals[0], program.cycle + 1),
      goalText: draft.goalText, days: applied.days, phases: applied.phases, baseDays, basePhases, changes,
      schedule: buildSchedule(baseDays, pickDays(p.trainingDays, baseDays.length), start, 4),
      targets: [...targetsFor(baseDays.length, p), ...(focus.length ? [`Mantener el trabajo prioritario de ${focus.join(' y ')}.`] : [])],
      recovery: recoveryFor(p), createdAt: now, updatedAt: now,
    }
  }
}

export const defaultEngine: AdaptationEngine = new RuleEngine()

/** Sugerencia dentro del ciclo: nunca se aplica sola. */
export function midCycleSuggestion(item: PlanItem, ex: Exercise | undefined, perf: Performance[], unit: Unit, inv: Inventory): { weightKg: number; text: string } | null {
  if (!ex || !needsWeight(ex) || !item.weightKg || !isReady(perf)) return null
  const last = perf.at(-1)!
  if (last.topKg + 0.01 < item.weightKg) return null
  const to = nextLoad(last.topKg, ex, unit, inv)
  if (!reaches(to, ex, unit, inv)) return null
  if ((to - last.topKg) / last.topKg > 0.15) return null
  return { weightKg: to, text: `Dos sesiones seguidas en el tope con ${fmtWeight(last.topKg, loadSpec(ex, unit, inv).unit)}. Puedes probar ${fmtWeight(to, loadSpec(ex, unit, inv).unit, ex)}.` }
}
