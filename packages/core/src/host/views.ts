/** Lo que muestra cada pantalla, con textos y valores ya resueltos. No cambia ningún dato. */
import { GEAR_CATEGORIES, GOALS, JOINTS, MOVEMENT_TAGS, MUSCLES, TEMP_STATUS, type Entry, type Exercise, type Joint, type PlanDay, type Profile, type Program, type Session, type WeekPhase } from '@hunter/core/domain/schemas'
import { DAY_NAMES, difficultyLabel, experienceLabel, gearCategoryLabel, gearStatusLabel, goalLabel, jointLabel, muscleLabel, patternLabel, phaseLabel, tagLabel, weightSourceLabel } from '@hunter/core/domain/labels'
import { GEAR, GEAR_MAP, GEAR_PRESETS } from '@hunter/core/data/equipment'
import { gearFor, inventoryOf, loadSpec, missingGear, planGaps } from '@hunter/core/arsenal/inventory'
import { comparable, doneSets, entryVolume, finished, performances } from '@hunter/core/adaptation/performance'
import { midCycleSuggestion } from '@hunter/core/adaptation/ruleEngine'
import { draw, mix, type Ink, type Pose, type Prim } from '@hunter/core/illustrations/engine'
import { POSES } from '@hunter/core/illustrations/poses'
import { addDays, diffDays, fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { displayValue, fmtWeight, fromUnit, needsWeight, toUnit } from '@hunter/core/lib/units'
import { activeMissions, confirmLabel, tracking } from '@hunter/core/rpg/missions'
import { profileErrors } from '@hunter/core/rules/profile'
import { sessionStatus, setDefaults } from '@hunter/core/rules/session'
import { minutesOf, overview } from '@hunter/core/stats/stats'
import { dayMinutes } from '@hunter/core/training/generator'
import { fmtDone, fmtLoad, fmtReps, fmtRest, resolveItem } from '@hunter/core/training/load'
import { currentWeek, cycleEnd, cycleFinished, nextSlot, programSessions, slotState, type SlotState } from '@hunter/core/training/schedule'
import { alternatives, matchLabel, matchLevel } from '@hunter/core/training/selection'
import { merge } from '@hunter/core/transfer/merge'
import type { Kind } from '@hunter/core/transfer/package'
import { dataOf, exercisesOf, find, inventory, settingsOf, snapshot, syncOf, world, type Ctx } from './state'

type Tone = 'info' | 'warn' | 'bad'
interface Note { tone: Tone; text: string }
const mapFor = (c: Ctx) => new Map(exercisesOf(c.db).map((e) => [e.id, e]))
const gearNames = (c: Ctx) => (c.db.customGear.length ? new Map([...GEAR_MAP, ...c.db.customGear.map((g) => [g.id, g] as const)]) : GEAR_MAP)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// ── Plan
const dayView = (c: Ctx, p: Program, day: PlanDay, phase?: WeekPhase) => {
  const map = mapFor(c), here = inventory(c.db), inv = inventoryOf(c.db.gyms.find((g) => g.id === p.gymId) ?? c.db.gyms.find((g) => g.id === here.gymId)), unit = c.db.profile[0].unit, names = gearNames(c)
  return {
    id: day.id, title: `Día ${p.days.indexOf(day) + 1}: ${day.name}`, detail: `${day.focus.map((m) => muscleLabel[m]).join(', ')} · unos ${dayMinutes(day, map)} min`,
    items: day.items.map((i) => {
      const ex = map.get(i.exerciseId), r = resolveItem(i, phase ?? { week: 1, phase: 'progresion', rir: 2, setDelta: 0, loadFactor: 1, description: '' }, ex, unit, inv), u = ex ? loadSpec(ex, unit, inv).unit : unit
      const miss = ex ? missingGear(ex, here, names) : []
      return {
        exerciseId: i.exerciseId, name: ex?.name ?? 'Ejercicio eliminado', dose: `${r.sets} × ${fmtReps(r, ex)}`, load: fmtLoad(r.weightKg, u, ex), open: r.weightKg == null && !!ex && needsWeight(ex),
        detail: `Descanso ${fmtRest(r.restSec)}${ex && needsWeight(ex) && i.weightKg != null ? ` · ${weightSourceLabel[i.weightSource]}` : ''}${i.note ? ` · ${i.note}` : ''}`, missing: miss.length ? `Falta en ${here.gymName}: ${miss.join(', ')}` : '',
      }
    }),
  }
}
function gymFit(c: Ctx, p: Program): Note | null {
  const inv = inventory(c.db), gaps = planGaps(p, mapFor(c), inv)
  if (gaps.length) return { tone: 'warn', text: `${gaps.length === 1 ? 'Un ejercicio del plan no se puede' : `${gaps.length} ejercicios del plan no se pueden`} hacer en «${inv.gymName}»: ${gaps.slice(0, 4).map((e) => e.name).join(', ')}${gaps.length > 4 ? ` y ${gaps.length - 4} más` : ''}.` }
  if (p.gymId && inv.gymId && p.gymId !== inv.gymId) return { tone: 'info', text: `Este plan se creó para «${p.gymName}» y ahora entrenas en «${inv.gymName}». Todos los ejercicios se pueden hacer aquí; en máquinas y poleas tendrás que ajustar el peso.` }
  return null
}
const stateLabel: Record<SlotState, string> = { completada: 'Completada', parcial: 'Parcial', activa: 'En curso', omitida: 'Omitida', hoy: 'Hoy', pendiente: 'Pendiente', atrasada: 'Atrasada' }
const activeOf = (c: Ctx) => c.db.programs.find((p) => p.status === 'activo')
const proposalOf = (c: Ctx) => c.db.programs.find((p) => p.status === 'propuesto')

function next(c: Ctx, p: Program) {
  const { today } = c.env, { sessions } = c.db
  if (cycleFinished(p, sessions, today)) return { kind: 'finished' as const, title: 'Ciclo terminado' }
  const slot = nextSlot(p, sessions, today)
  if (!slot) return null
  const day = p.days.find((x) => x.id === slot.dayId)!, st = slotState(slot, programSessions(p, sessions), today), phase = p.phases.find((f) => f.week === slot.week)!
  const now = slot.date <= today, wait = diffDays(today, slot.date), left = diffDays(today, cycleEnd(p)), open = sessions.some((s) => s.status === 'activa')
  const notes: Note[] = []
  if (wait > 0) notes.push({ tone: 'info', text: sessions.some((x) => x.date === today && x.status !== 'activa') ? 'Ya has entrenado hoy. Ahora toca recuperar.' : 'Hoy es día de descanso. Recuperarte también hace avanzar el plan.' })
  if (phase.phase === 'recuperacion') notes.push({ tone: 'info', text: 'Semana de recuperación: menos series y carga a propósito. Cuenta igual para tu progreso.' })
  if (left <= 6 && currentWeek(p, today) === p.weeks) notes.push({ tone: 'info', text: `El ciclo termina en ${plural(left, 'día', 'días')}. Después harás tu evaluación mensual.` })
  return {
    kind: 'slot' as const, programId: p.id, slotId: slot.id, hot: now, title: st === 'activa' ? 'Sesión en curso' : slot.date === today ? 'Entrenamiento de hoy' : now ? 'Entrenamiento pendiente' : 'Próximo entrenamiento',
    name: day.name, date: `${fmtDay(slot.date)}${wait > 0 ? (wait === 1 ? ' (mañana)' : ` (en ${wait} días)`) : ''}`, focus: day.focus.map((m) => muscleLabel[m]).join(', '),
    info: `${plural(day.items.length, 'ejercicio', 'ejercicios')} · unos ${dayMinutes(day, mapFor(c))} min · Semana ${slot.week}, ${phaseLabel[phase.phase].toLowerCase()}`,
    action: open ? 'Continuar' : now ? 'Empezar' : 'Adelantar sesión', notes, day: dayView(c, p, day, phase).items,
  }
}

// ── Sesión
/** Sugerencia de carga para un ejercicio sin empezar, y a qué parte del plan pertenece. */
export function tipFor(c: Ctx, s: Session, e: Entry) {
  const program = c.db.programs.find((x) => x.id === s.programId), day = program?.days.find((x) => x.id === s.dayId), item = day?.items.find((i) => i.id === e.itemId), ex = exercisesOf(c.db).find((x) => x.id === e.exerciseId)
  if (!program || !day || !item || !ex || e.replacedId || s.phase === 'recuperacion' || doneSets(e).length || e.target.weightKg !== item.weightKg) return null
  const tip = midCycleSuggestion(item, ex, performances(e.exerciseId, comparable(c.db.sessions, ex, s.gymId), ex), c.db.profile[0].unit, inventory(c.db))
  return tip && { tip, program, day, item, ex }
}
function entryView(c: Ctx, s: Session, e: Entry, map: Map<string, Exercise>) {
  const ex = map.get(e.exerciseId), me = c.db.profile[0], inv = inventory(c.db), now = inventory(c.db, c.env.now), unit = e.unit ?? me.unit
  const spec = ex && loadSpec(ex, me.unit, inv), last = performances(e.exerciseId, comparable(c.db.sessions.filter((x) => x.id !== s.id), ex, s.gymId), ex).at(-1)
  const cardio = ex?.loadType === 'cardio', help = ex?.loadType === 'asistida', secs = ex?.metric === 'segundos', needs = !!ex && needsWeight(ex), free = !!ex && !!gearFor(ex, now)
  const allDone = e.sets.every((x) => x.done), started = doneSets(e).length > 0, step = Math.round(toUnit(spec?.step || 0, unit) * 100) / 100 || 1, notes: Note[] = [], found = tipFor(c, s, e)
  if (e.discomfort === 'dolor') notes.push({ tone: 'bad', text: 'Detén este ejercicio. No sigas con dolor. Prueba una alternativa que no moleste o pasa al siguiente. Si el dolor es fuerte o persiste, termina la sesión y consulta con un profesional sanitario.' })
  if (ex && !free && !allDone) notes.push({ tone: 'warn', text: `${gearFor(ex, inv) ? 'Has marcado su equipo como ocupado o no disponible por ahora.' : `En «${inv.gymName}» falta: ${missingGear(ex, inv, gearNames(c)).join(', ')}.`} Puedes sustituirlo o dejarlo para el final.` })
  if (help && !started) notes.push({ tone: 'info', text: 'En esta máquina el peso es ayuda: cuanto más pongas, más fácil será.' })
  if (needs && e.target.weightKg == null && !started) notes.push({ tone: 'info', text: `Serie de calibración: empieza ligero y busca un peso con el que termines pudiendo hacer unas ${e.target.rir} repeticiones más.` })
  const open = e.sets.findIndex((x) => !x.done)
  return {
    id: e.id, exerciseId: e.exerciseId, name: ex?.name ?? 'Ejercicio', sub: [ex && muscleLabel[ex.primary], e.gear?.map((g) => g.name).join(', ')].filter(Boolean).join(' · '), replaced: e.replacedId ? `En lugar de ${map.get(e.replacedId)?.name ?? 'otro ejercicio'}` : '',
    facts: [
      ['Objetivo', `${e.target.sets} × ${fmtReps(e.target, ex)}`], [cardio ? 'Intensidad' : 'Peso', fmtLoad(e.target.weightKg, unit, ex)], ['Descanso', fmtRest(e.target.restSec)], ...(cardio ? [] : [['Reserva', `RIR ${e.target.rir}`]]),
      ['Última vez', last ? `${last.topKg ? `${fmtWeight(last.topKg, unit, ex)} · ` : ''}${last.reps.map((r) => fmtDone(r, ex)).join(', ')} (${fmtShort(last.date)})` : 'sin registros'],
    ], notes, tip: found && { text: found.tip.text, action: `Usar ${fmtWeight(found.tip.weightKg, unit)}` }, swap: e.discomfort === 'dolor' || !free,
    discomfort: e.discomfort, text: e.notes, done: e.sets.filter((x) => x.done).length, allDone, current: open < 0 ? e.sets.length - 1 : open, canRemove: e.sets.length > 1 && !e.sets.at(-1)!.done,
    effort: !cardio, minutes: cardio,
    weight: ex?.loadType === 'banda' || cardio ? null : { label: ex?.loadType === 'corporal' ? `Lastre (${unit})` : help ? `Ayuda (${unit})` : `Peso (${unit}${ex?.perHand ? ' por mano' : ''})`, step, max: unit === 'kg' ? 1000 : 2200 },
    reps: { label: cardio ? 'Minutos' : secs ? 'Segundos' : 'Repeticiones', step: secs && !cardio ? 5 : 1, max: cardio ? 60 : 3600 },
    sets: e.sets.map((x, i) => {
      const d = setDefaults(e, i, ex, last)
      return {
        done: x.done, text: x.done ? `${x.weightKg ? `${fmtWeight(x.weightKg, unit)} × ` : ''}${fmtDone(x.reps ?? 0, ex)}` : '', extra: x.done ? (x.rir != null ? `RIR ${x.rir}` : x.rpe != null ? `RPE ${x.rpe}` : '') : '',
        weight: d.weightKg == null ? (needs || help ? null : 0) : displayValue(d.weightKg, unit), reps: d.reps == null ? null : cardio ? Math.round(d.reps / 6) / 10 : d.reps, rir: x.rir ?? null, rpe: x.rpe ?? null,
      }
    }),
  }
}

// ── Figuras
const INKS: Ink[] = ['edge', 'far', 'body', 'primary', 'secondary', 'gear', 'pad', 'floor']
const r1 = (n: number) => Math.round(n * 10) / 10
/** Cada trazo en números: tipo (0 línea, 1 círculo, 2 aro), tinta, grosor o radio, y sus puntos. */
const flat = (p: Prim) => (p.k === 'line' ? [0, INKS.indexOf(p.ink), p.w, r1(p.a[0]), r1(p.a[1]), r1(p.b[0]), r1(p.b[1])] : p.k === 'dot' ? [1, INKS.indexOf(p.ink), p.r, r1(p.c[0]), r1(p.c[1])] : [2, INKS.indexOf(p.ink), p.w, r1(p.c[0]), r1(p.c[1]), p.r])
const FRAMES = 16
const brief = (c: Ctx, e: Exercise) => ({ id: e.id, name: e.name, sub: `${muscleLabel[e.primary]} · ${gearFor(e, inventory(c.db, c.env.now))?.map((g) => g.name).join(', ') || 'Peso corporal'}` })
const KIND: Record<Kind, string> = { respaldo: 'Respaldo completo', transferencia: 'Transferencia completa', incremental: 'Solo novedades' }
const when = (ms: number) => fmtDay(toISO(new Date(ms))).toLowerCase()

export const views = {
  boot: (c: Ctx) => ({ profile: !!c.db.profile[0], sessionId: c.db.sessions.find((s) => s.status === 'activa')?.id ?? null }),
  /** Opciones del alta. */
  options: () => ({
    levels: ([['principiante', 'Menos de un año, o vuelves tras un parón largo.'], ['intermedio', 'Entrenas con regularidad y dominas los ejercicios básicos.'], ['avanzado', 'Varios años con planes estructurados.']] as const).map(([id, detail]) => ({ id, name: experienceLabel[id], detail })),
    goals: GOALS.map((id) => ({ id, name: goalLabel[id] })), muscles: MUSCLES.map((id) => ({ id, name: muscleLabel[id] })), joints: JOINTS.map((id) => ({ id, name: jointLabel[id] })), tags: MOVEMENT_TAGS.map((id) => ({ id, name: tagLabel[id] })), days: DAY_NAMES,
    presets: GEAR_PRESETS.map(([name, ids]) => ({ name, ids })), gear: GEAR_CATEGORIES.map((k) => ({ name: gearCategoryLabel[k], items: GEAR.filter((g) => g.category === k).map((g) => ({ id: g.id, name: g.name })) })),
  }),
  checkProfile: (_c: Ctx, i: { alias: string; age?: number; heightCm?: number; weight?: number; unit: Profile['unit']; goals: Profile['goals']; trainingDays: number[] }) => ({ ...profileErrors({ ...i, bodyWeightKg: i.weight == null ? undefined : fromUnit(i.weight, i.unit) }), kg: i.weight == null ? null : fromUnit(i.weight, i.unit) }),
  home: (c: Ctx) => {
    const { db } = c, { today } = c.env, snap = snapshot(db), st = overview(snap, today), p = activeOf(c), proposal = proposalOf(c)
    return {
      alias: db.profile[0].alias, level: st.level.level, rank: st.rank, xp: st.level.into, xpNeed: st.level.need, proposal: proposal ? proposal.name : null, fit: p && !proposal ? gymFit(c, p) : null, active: !!p, next: p ? next(c, p) : null,
      missions: activeMissions(snap, today).daily.map((m) => ({ id: m.id, title: m.title, detail: m.detail, done: m.done, xp: m.xp, action: m.manual && !m.done ? confirmLabel(m.id) : null, track: m.manual ? tracking(db.checks, m.id, today) : null })),
      stats: [['Días entrenados este mes', `${st.monthWorkouts}`], ['Esta semana', st.weekPlanned ? `${st.weekDone} de ${st.weekPlanned}` : `${st.weekDone}`], ['Semanas seguidas', `${st.streak}`], ['Récords personales', `${st.records.length}`]],
    }
  },
  proposal: (c: Ctx) => {
    const p = proposalOf(c), { today } = c.env, active = activeOf(c)
    if (!p) return null
    const start = c.db.sessions.some((x) => x.date === today && x.status !== 'activa') ? addDays(today, 1) : today, days = (n: number) => { const iso = addDays(today, n); return { iso, name: n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : fmtDay(iso) } }
    return {
      id: p.id, name: p.name, sub: `${p.goalText}. ${plural(p.days.length, 'sesión', 'sesiones')} por semana durante 4 semanas.${p.gymName ? ` ${p.gymName}.` : ''}`, fit: gymFit(c, p), warnings: p.warnings,
      changes: p.changes.filter((x) => x.accepted && (x.patch || x.phasePatch || x.type === 'estructura')).map((x) => ({ title: x.summary, detail: x.reason })),
      phases: p.phases.map((f) => ({ title: `Semana ${f.week}: ${phaseLabel[f.phase]}`, detail: `${f.description} Deja unas ${f.rir} repeticiones en reserva.` })), days: p.days.map((d) => dayView(c, p, d)), targets: p.targets, recovery: p.recovery,
      start, starts: Array.from({ length: 8 }, (_, n) => days(n)).filter((d) => d.iso >= start), replaces: active ? `«${active.name}» pasará al historial con todos sus registros.${c.db.reports.some((r) => r.programId === active.id) ? '' : ' Todavía no has evaluado ese ciclo.'}` : null,
    }
  },
  plan: (c: Ctx) => {
    const p = activeOf(c), { today } = c.env
    if (!p) return null
    const week = currentWeek(p, today), phase = p.phases.find((f) => f.week === week), own = programSessions(p, c.db.sessions)
    return {
      name: p.name, sub: `Semana ${week} de ${p.weeks}${phase ? `: ${phaseLabel[phase.phase].toLowerCase()}` : ''}`, detail: phase?.description ?? '', fit: gymFit(c, p),
      schedule: p.schedule.filter((s) => s.week === week).map((s) => ({ date: fmtDay(s.date), name: p.days.find((d) => d.id === s.dayId)?.name ?? '', state: stateLabel[slotState(s, own, today)], done: ['completada', 'parcial'].includes(slotState(s, own, today)) })),
      days: p.days.map((d) => dayView(c, p, d, phase)), done: own.filter(finished).length, total: p.schedule.filter((s) => s.skipped !== 'salud').length,
    }
  },
  session: (c: Ctx, i: { sessionId: string }) => {
    const s = c.db.sessions.find((x) => x.id === i.sessionId)
    if (!s || s.status !== 'activa') return null
    const total = s.entries.reduce((a, e) => a + e.sets.length, 0), done = s.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0), map = mapFor(c)
    return { id: s.id, name: s.dayName, phase: phaseLabel[s.phase], done, total, partial: sessionStatus(s) === 'parcial', notes: s.notes, entries: s.entries.map((e) => entryView(c, s, e, map)) }
  },
  swap: (c: Ctx, i: { sessionId: string; entryId: string }) => {
    const s = find(c.db.sessions, i.sessionId, 'Esa sesión ya no existe.'), e = find(s.entries, i.entryId, 'Ese ejercicio ya no está en la sesión.'), all = exercisesOf(c.db), ex = find(all, e.exerciseId, 'Ese ejercicio ya no está en el catálogo.')
    const w = world(c), inv = w.inventory, pain = e.discomfort === 'dolor', joints = Object.keys(ex.stress) as Joint[], load = (x: Exercise) => joints.reduce((a, j) => a + (x.stress[j] ?? 0), 0)
    // Con dolor se ordena antes lo que menos carga las mismas zonas.
    const found = alternatives(ex, all, w.profile, w.available, s.entries.map((x) => x.exerciseId)), list = pain ? [...found].sort((a, b) => load(a) - load(b)) : found
    const card = (x: Exercise) => ({ ...brief(c, x), match: matchLabel[matchLevel(ex, x)] }), done = doneSets(e).length, notes: Note[] = []
    if (!gearFor(ex, inv)) notes.push({ tone: 'warn', text: `En «${inv.gymName}» falta: ${missingGear(ex, inv, gearNames(c)).join(', ')}.` })
    if (pain) notes.push({ tone: 'bad', text: 'Primero aparece lo que menos carga las mismas zonas. Si también molesta, déjalo por hoy.' })
    return {
      title: `Sustituir ${ex.name}`, detail: `${patternLabel[ex.pattern]} · ${[ex.primary, ...ex.secondary].map((m) => muscleLabel[m]).join(', ')}. Solo cambia la sesión de hoy${done ? '; se conserva lo que ya has hecho y el sustituto ocupa las series que faltan' : ''}.`, notes,
      gear: (gearFor(ex, inv) ?? []).map((g) => ({ id: g.id, name: g.name, status: c.db.tempStatus.find((t) => t.id === g.id && t.until > c.env.now)?.status ?? null })), statuses: TEMP_STATUS.map((id) => ({ id, name: gearStatusLabel[id] })),
      good: list.filter((x) => matchLevel(ex, x) >= 2).slice(0, 8).map(card), other: list.filter((x) => matchLevel(ex, x) === 1).slice(0, 6).map(card), none: `Ahora mismo no hay ningún ejercicio equivalente con el equipo disponible en «${inv.gymName}». Puedes dejar este ejercicio para el final, saltarlo o elegir otro trabajo.`,
    }
  },
  /** Catálogo completo. Con `available`, solo lo que se puede hacer ahora con el equipo del gimnasio. */
  catalog: (c: Ctx, i: { available?: boolean; exclude?: string[] }) => {
    const now = inventory(c.db, c.env.now)
    return exercisesOf(c.db).filter((e) => !i.exclude?.includes(e.id) && (!i.available || gearFor(e, now))).map((e) => (i.available ? brief(c, e) : { id: e.id, name: e.name, sub: muscleLabel[e.primary] }))
  },
  exercise: (c: Ctx, i: { exerciseId: string }) => {
    const e = find(exercisesOf(c.db), i.exerciseId, 'Ese ejercicio ya no está en el catálogo.')
    return { name: e.name, sub: `${[e.primary, ...e.secondary].map((m) => muscleLabel[m]).join(', ')} · ${difficultyLabel[e.difficulty]}`, description: e.description, steps: e.steps, mistakes: e.mistakes }
  },
  /** Ilustración propia en movimiento, o la foto del ejercicio. En miniatura, solo la postura final. */
  figure: (c: Ctx, i: { exerciseId: string; thumb?: boolean }) => {
    const e = exercisesOf(c.db).find((x) => x.id === i.exerciseId), p = e && !e.photo ? POSES[e.id] : undefined, at = (k: number): Pose => (k === 0 ? p!.a : k === FRAMES ? p!.b : mix(p!.a, p!.b, k / FRAMES))
    return { photo: e?.photo ?? null, frames: e && p ? (i.thumb ? [FRAMES] : Array.from({ length: FRAMES + 1 }, (_, k) => k)).map((k) => draw(at(k), p.gear, e.primary, e.secondary).map(flat)) : [] }
  },
  summary: (c: Ctx, i: { sessionId: string }) => {
    const s = find(c.db.sessions, i.sessionId, 'Esa sesión ya no existe.'), map = mapFor(c), unit = c.db.profile[0].unit, volume = s.entries.reduce((a, e) => a + entryVolume(e, map.get(e.exerciseId)), 0)
    return {
      title: s.dayName, status: s.status === 'completada' ? 'Sesión completada' : 'Sesión parcial', date: fmtDay(s.date), minutes: Math.round(minutesOf(s)), volume: volume ? fmtWeight(volume, unit) : '',
      entries: s.entries.map((e) => { const ex = map.get(e.exerciseId), u = e.unit ?? unit; return { name: ex?.name ?? 'Ejercicio', sets: doneSets(e).map((x) => `${x.weightKg ? `${fmtWeight(x.weightKg, u)} × ` : ''}${fmtDone(x.reps ?? 0, ex)}`).join(', ') || 'Sin series' } }),
    }
  },
  settings: (c: Ctx) => { const s = settingsOf(c.db); return { restSound: s.restSound, restVibrate: s.restVibrate, reduceMotion: s.reduceMotion } },
  transfer: (c: Ctx) => ({
    name: syncOf(c).name, open: c.db.sessions.some((s) => s.status === 'activa'), profile: !!c.db.profile[0], peers: c.db.peers.map((p) => ({ id: p.id, name: p.name })), undo: c.db.undo[0] ? when(c.db.undo[0].at) : null,
    conflicts: [...c.db.conflicts].sort((a, b) => b.at - a.at).slice(0, 50).map((x) => ({ title: x.title, date: fmtShort(toISO(new Date(x.at))), kept: x.kept, discarded: x.discarded })),
  }),
  /** Qué cambiaría el archivo abierto con las respuestas dadas. */
  preview: (c: Ctx, i: { answers: Record<string, string> }) => {
    const { pkg, backup: b } = c.opened, { id: _i, name: _n, ...state } = syncOf(c), me = c.db.profile[0]
    const restore = b ? { text: `Respaldo del ${when(Date.parse(b.exportedAt))}: ${b.data.profile[0]?.alias ?? 'sin perfil'}, ${plural(b.data.programs.length, 'plan', 'planes')} y ${plural(b.data.sessions.length, 'sesión', 'sesiones')}.`, replaces: !!me } : null
    if (!pkg) return restore && { restore, file: null }
    const m = pkg.manifest, a = m.about
    const file = { title: `${KIND[m.kind]} de «${m.installation.name}»`, detail: `${a.alias}, ${when(Date.parse(m.exportedAt))}. ${plural(a.sessions, 'entrenamiento', 'entrenamientos')}${a.from ? ` entre el ${fmtShort(a.from)} y el ${fmtShort(a.to!)}` : ''}.` }
    // Con una sesión abierta no se combina, pero sí se puede ver qué archivo es.
    if (c.db.sessions.some((s) => s.status === 'activa')) return { restore, file, blocked: 'Termina o descarta la sesión en curso antes de combinar datos.' }
    const r = merge({ data: dataOf(c.db), state }, pkg, i.answers, c.env)
    // Dos historiales que nunca se han enlazado: puede ser de otra persona.
    const stranger = !!me && state.hunterId !== m.hunterId && !(c.db.sync[0] && m.knows[state.me])
    return {
      restore, file, gap: r.gap, lines: r.lines, notices: r.notices, questions: r.questions, pending: r.questions.filter((q) => !i.answers[q.id]).length, fresh: !me,
      stranger: stranger ? `Es la primera vez que unes estos equipos. Aquí está ${me.alias}, con ${plural(c.db.sessions.length, 'entrenamiento', 'entrenamientos')}; en el archivo, ${a.alias}, con ${a.sessions}.` : null,
    }
  },
} satisfies Record<string, (c: Ctx, i: never) => unknown>
