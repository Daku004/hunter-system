/** Generador de programas por reglas: división semanal → huecos → ejercicio mejor puntuado → dosis. */
import type { Exercise, Goal, Muscle, Pattern, PlanDay, PlanItem, Profile, Program, WeekPhase } from '@hunter/core/domain/schemas'
import { goalLabel, muscleLabel, patternLabel } from '@hunter/core/domain/labels'
import { needsWeight } from '@hunter/core/lib/units'
import type { Env } from '@hunter/core/env'
import { estimateWeight } from './load'
import { fitsLevel, isAllowed, personalConflicts } from './selection'
import type { Inventory } from '@hunter/core/arsenal/inventory'
import { buildSchedule, pickDays } from './schedule'

interface Slot { pattern?: Pattern; muscle?: Muscle; role: PlanItem['role'] }
const P = (pattern: Pattern, muscle?: Muscle): Slot => ({ pattern, muscle, role: 'principal' })
const A = (muscle: Muscle, pattern: Pattern = 'aislamiento'): Slot => ({ pattern, muscle, role: 'accesorio' })

const T: Record<string, Slot[]> = {
  fullA: [P('sentadilla'), P('empuje-horizontal', 'pecho'), P('tiron-horizontal'), P('bisagra'), A('hombros'), A('core', 'core'), A('biceps')],
  fullB: [P('bisagra'), P('empuje-vertical', 'hombros'), P('tiron-vertical'), P('zancada'), A('pecho', 'empuje-horizontal'), A('core', 'core'), A('triceps')],
  fullC: [P('zancada'), P('empuje-horizontal', 'pecho'), P('tiron-vertical'), P('bisagra', 'gluteos'), A('hombros'), A('biceps'), A('core', 'core')],
  upperA: [P('empuje-horizontal', 'pecho'), P('tiron-horizontal'), P('empuje-vertical', 'hombros'), P('tiron-vertical'), A('hombros'), A('biceps'), A('triceps')],
  upperB: [P('tiron-vertical'), P('empuje-horizontal', 'pecho'), P('tiron-horizontal'), A('hombros'), A('triceps'), A('biceps'), A('pecho')],
  lowerA: [P('sentadilla'), P('bisagra', 'isquios'), P('zancada'), A('isquios'), A('pantorrillas'), A('core', 'core')],
  lowerB: [P('bisagra', 'isquios'), P('sentadilla'), P('bisagra', 'gluteos'), A('cuadriceps'), A('pantorrillas'), A('core', 'core')],
  push: [P('empuje-horizontal', 'pecho'), P('empuje-vertical', 'hombros'), P('empuje-horizontal', 'pecho'), A('hombros'), A('triceps'), A('pecho')],
  pull: [P('tiron-vertical'), P('tiron-horizontal'), P('tiron-horizontal'), A('biceps'), A('hombros'), A('core', 'core'), A('biceps')],
}
const SPLITS: Record<number, string[]> = {
  1: ['fullA'], 2: ['fullA', 'fullB'], 3: ['fullA', 'fullB', 'fullC'], 4: ['upperA', 'lowerA', 'upperB', 'lowerB'],
  5: ['upperA', 'lowerA', 'push', 'pull', 'lowerB'], 6: ['push', 'pull', 'lowerA', 'upperB', 'lowerB', 'pull'],
}
const TITLES: Record<string, string> = {
  fullA: 'Cuerpo completo A', fullB: 'Cuerpo completo B', fullC: 'Cuerpo completo C', upperA: 'Torso A', upperB: 'Torso B',
  lowerA: 'Pierna A', lowerB: 'Pierna B', push: 'Empuje', pull: 'Tirón',
}
const PROGRAM_NAME: Record<Goal, string> = {
  hipertrofia: 'Protocolo Coloso', fuerza: 'Protocolo Titán', resistencia: 'Protocolo Incansable',
  acondicionamiento: 'Protocolo Vanguardia', recomposicion: 'Protocolo Metamorfosis', grupos: 'Protocolo Enfoque',
}
export const programName = (goal: Goal, cycle: number) => `${PROGRAM_NAME[goal]} · Ciclo ${cycle}`

export function phasesFor(p: Profile): WeekPhase[] {
  const easy = p.age < 16 || p.age > 60 ? 1 : 0
  const w = (week: number, phase: WeekPhase['phase'], rir: number, setDelta: number, loadFactor: number, description: string): WeekPhase => ({ week, phase, rir: rir + easy, setDelta, loadFactor, description })
  const base = [
    w(1, 'adaptacion', 3, 0, 1, 'Ajusta técnica y cargas. Termina cada serie con margen.'),
    w(2, 'progresion', 2, 0, 1, 'Busca más repeticiones dentro del rango, con la misma técnica.'),
  ]
  return p.experience === 'principiante'
    ? [...base, w(3, 'progresion', 2, 0, 1, 'Sigue sumando repeticiones. Sube la carga solo si el sistema lo sugiere.'), w(4, 'consolidacion', 2, 0, 1, 'Repite con solidez lo conseguido. Estos datos pesan en tu evaluación.')]
    : [...base, w(3, 'intensificacion', 1, 0, 1, 'La semana más exigente. No llegues al fallo.'), w(4, 'recuperacion', 4, -1, 0.9, 'Menos series y carga para asimilar el trabajo. Es parte del plan.')]
}

export function dose(ex: Exercise, goal: Goal, role: PlanItem['role'], p: Profile): Pick<PlanItem, 'sets' | 'repMin' | 'repMax' | 'restSec'> {
  const beginner = p.experience === 'principiante'
  const main = role === 'principal'
  if (ex.loadType === 'cardio') return beginner ? { sets: 1, repMin: 300, repMax: 480, restSec: 60 } : { sets: 1, repMin: 480, repMax: 600, restSec: 60 }
  const sets = main ? (beginner ? 3 : 4) : p.experience === 'avanzado' ? 3 : beginner ? 2 : 3
  if (ex.metric === 'segundos') return { sets: beginner ? 2 : 3, repMin: beginner ? 20 : 30, repMax: beginner ? 40 : 60, restSec: 45 }
  if (ex.pattern === 'core' && !needsWeight(ex)) return { sets: Math.min(sets, 3), repMin: 8, repMax: 15, restSec: 45 }
  const careful = p.age < 16 || p.age > 60
  const free = !needsWeight(ex)
  const table: Record<Goal, [number, number, number]> = main
    ? { fuerza: beginner || careful ? [6, 8, 150] : [4, 6, 180], hipertrofia: beginner ? [8, 12, 90] : [6, 10, 120], grupos: [8, 12, 90], recomposicion: [8, 12, 75], acondicionamiento: [12, 15, 60], resistencia: [15, 20, 45] }
    : { fuerza: [8, 10, 90], hipertrofia: [10, 15, 60], grupos: [10, 15, 60], recomposicion: [10, 15, 60], acondicionamiento: [12, 15, 45], resistencia: [15, 20, 45] }
  let [lo, hi, rest] = table[goal]
  if (free && hi < 12) { lo = 6; hi = 12 } // sin kilos regulables el esfuerzo se ajusta con repeticiones
  if (careful && hi < 10) { lo = Math.max(lo, 8); hi = Math.max(hi, 10) }
  return { sets, repMin: lo, repMax: hi, restSec: rest }
}

export const itemSeconds = (i: Pick<PlanItem, 'sets' | 'restSec' | 'repMax'>, ex?: Exercise) => {
  const work = (ex?.metric === 'segundos' ? i.repMax : i.repMax * 3.5) * (ex?.unilateral ? 2 : 1)
  return i.sets * (work + i.restSec) + 60
}
export const WARMUP_MIN = 8
export const dayMinutes = (d: PlanDay, map: Map<string, Exercise>) =>
  Math.round(WARMUP_MIN + d.items.reduce((a, i) => a + itemSeconds(i, map.get(i.exerciseId)), 0) / 60)

export function focusOf(items: PlanItem[], map: Map<string, Exercise>): Muscle[] {
  const count = new Map<Muscle, number>()
  for (const i of items) { const e = map.get(i.exerciseId); if (e) count.set(e.primary, (count.get(e.primary) ?? 0) + i.sets) }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m)
}

export interface GenerateInput {
  profile: Profile; exercises: Exercise[]
  /** Inventario activo. Nada fuera de él puede entrar en el plan. */
  inventory: Inventory
  startDate: string; cycle: number; previousId?: string
  env: Env
  /** Última carga de trabajo real por ejercicio (kg). */
  knownWeights?: Map<string, number>
}

export function generateProgram({ profile: p, exercises, inventory: inv, startDate, cycle, previousId, env, knownWeights = new Map() }: GenerateInput): Program {
  const map = new Map(exercises.map((e) => [e.id, e]))
  const goal = p.goals[0]
  const warnings: string[] = []
  const cap = p.experience === 'principiante' ? 4 : 6
  const n = Math.min(p.trainingDays.length, cap)
  if (n < p.trainingDays.length) warnings.push(`Has indicado ${p.trainingDays.length} días. Como estás empezando, el plan usa ${n} para dejar espacio a la recuperación.`)
  if (p.age < 16) warnings.push('Por tu edad, entrena con supervisión de un adulto cualificado y prioriza la técnica.')
  if (p.age > 60) warnings.push('Antes de empezar, consulta con un profesional sanitario si hace tiempo que no entrenas.')
  if (Object.keys(p.limitations).length || p.limitationNotes.trim()) warnings.push('El plan evita los ejercicios que cargan las zonas que indicaste, pero no sustituye una valoración profesional. Detén cualquier ejercicio que duela.')

  const pool = exercises.filter((e) => isAllowed(e, p, inv))
  const used = new Map<string, number>()
  const missing = new Set<string>()
  const conditioning = p.goals.some((g) => g === 'acondicionamiento' || g === 'recomposicion' || g === 'resistencia')
  const budget = (p.sessionMinutes - WARMUP_MIN) * 60
  const maxItems = p.experience === 'principiante' ? 6 : 8

  let dayPatterns = new Set<Pattern>()
  const score = (e: Exercise, slot: Slot) => {
    let s = 0
    if (p.preferExercises.includes(e.id)) s += 30
    if (knownWeights.has(e.id)) s += 12
    s -= (used.get(e.id) ?? 0) * 40
    if (needsWeight(e) || e.loadType === 'asistida') s += p.experience === 'principiante' ? 5 : 10
    if (p.experience === 'principiante') s += (3 - e.difficulty) * 5 + (e.loadType === 'maquina' || e.loadType === 'asistida' ? 3 : 0)
    else if (slot.role === 'principal') s += e.difficulty === 2 ? 6 : e.difficulty === 3 && p.experience === 'avanzado' ? 6 : 0
    if (goal === 'fuerza' && slot.role === 'principal' && e.loadType === 'barra') s += 10
    if (e.pattern === slot.pattern) s += 15
    if (e.loadType === 'cardio') s += 12
    // Al cubrir un hueco con otra cosa, mejor un movimiento que no esté ya en el día.
    else if (e.pattern !== 'aislamiento' && e.pattern !== slot.pattern && dayPatterns.has(e.pattern)) s -= 8
    return s
  }
  const choose = (slot: Slot, inDay: Set<string>) => {
    const free = pool.filter((e) => !inDay.has(e.id) && fitsLevel(e, p))
    const exact = free.filter((e) => (!slot.pattern || e.pattern === slot.pattern) && (!slot.muscle || e.primary === slot.muscle))
    const byMuscle = slot.muscle ? free.filter((e) => e.primary === slot.muscle && e.pattern !== 'acondicionamiento') : []
    const byPattern = slot.pattern && slot.role === 'principal' ? free.filter((e) => e.pattern === slot.pattern) : []
    const back = slot.pattern?.startsWith('tiron') ? free.filter((e) => e.primary === 'espalda') : []
    const list = [exact, byPattern, byMuscle, back].find((l) => l.length) ?? []
    return [...list].sort((a, b) => score(b, slot) - score(a, slot))[0]
  }
  const make = (e: Exercise, role: PlanItem['role']): PlanItem => {
    const d = dose(e, goal, role, p)
    const known = knownWeights.get(e.id)
    const w = known ?? estimateWeight(e, p, d.repMax, inv)
    return {
      id: env.id('i-'), exerciseId: e.id, role, ...d, sets: d.sets + (p.priorityMuscles.includes(e.primary) && d.sets < 4 ? 1 : 0),
      weightKg: w, weightSource: known != null ? 'historial' : w != null ? 'estimado' : 'por-calibrar', note: '',
    }
  }

  const days: PlanDay[] = SPLITS[n].map((key, idx) => {
    const slots = [...T[key]]
    // Un hueco extra para el grupo prioritario que ya se trabaja ese día.
    const extra = p.priorityMuscles.find((m) => slots.some((s) => s.muscle === m) || (key.startsWith('full') && idx === p.priorityMuscles.indexOf(m) % n))
    if (extra) slots.splice(Math.min(3, slots.length), 0, { muscle: extra, role: 'accesorio' })
    const inDay = new Set<string>()
    dayPatterns = new Set()
    const items: PlanItem[] = []
    const cond = conditioning ? choose({ pattern: 'acondicionamiento', role: 'accesorio' }, inDay) : undefined
    const condItem = cond ? make(cond, 'accesorio') : undefined
    let time = condItem ? itemSeconds(condItem, cond) : 0
    if (cond) inDay.add(cond.id)
    for (const slot of slots) {
      if (items.length >= maxItems) break
      const e = choose(slot, inDay)
      if (!e) { if (slot.role === 'principal') missing.add(slot.pattern!); continue }
      if (slot.pattern && slot.role === 'principal' && e.pattern !== slot.pattern) missing.add(slot.pattern)
      const it = make(e, slot.role)
      const t = itemSeconds(it, e)
      if (time + t > budget && items.length >= 3) continue
      time += t
      inDay.add(e.id); dayPatterns.add(e.pattern)
      items.push(it)
    }
    if (condItem && (time <= budget || items.length < 3)) items.push(condItem)
    items.forEach((i) => used.set(i.exerciseId, (used.get(i.exerciseId) ?? 0) + 1))
    items.sort((a, b) => (a.role === b.role ? 0 : a.role === 'principal' ? -1 : 1))
    // Si aun así no cabe en el tiempo disponible: primero menos series, después menos ejercicios.
    const total = () => items.reduce((a, i) => a + itemSeconds(i, map.get(i.exerciseId)), 0)
    while (total() > budget) {
      const big = [...items].reverse().reduce((a, b) => (b.sets > a.sets ? b : a))
      if (big.sets > 2) big.sets--
      else if (items.length > 1) items.pop()
      else break
    }
    const focus = focusOf(items, map)
    return { id: `d${idx + 1}`, name: TITLES[key] + (SPLITS[n].indexOf(key) !== idx ? ' B' : ''), focus, items }
  }).filter((d) => d.items.length)

  if (!days.length) throw new Error(`Con tus limitaciones y el equipo de «${inv.gymName}» no queda ningún ejercicio disponible. Revisa el Arsenal o tu perfil.`)
  // Lo que no se puede cubrir se dice con claridad: no se supone equipo que no está en el inventario.
  const byGear = [...missing].filter((m) => exercises.some((e) => e.pattern === m && fitsLevel(e, p) && !personalConflicts(e, p).length)), byLimits = [...missing].filter((m) => !byGear.includes(m))
  const list = (m: string[]) => m.map((x) => patternLabel[x as Pattern].toLowerCase()).join(', ')
  if (byGear.length) warnings.push(`En «${inv.gymName}» no hay equipo adecuado para: ${list(byGear)}. Ese hueco se ha cubierto con otro trabajo o queda libre. Si tienes más equipo, añádelo en el Arsenal y genera el plan de nuevo.`)
  if (byLimits.length) warnings.push(`Por tus limitaciones, preferencias o nivel no se incluye: ${list(byLimits)}.`)
  if (days.some((d) => d.items.some((i) => i.weightSource === 'por-calibrar' && needsWeight(map.get(i.exerciseId)!))))
    warnings.push('No hay datos suficientes para proponer todas las cargas. En la primera sesión elige un peso que te deje unas 3 repeticiones en reserva; el sistema lo usará como referencia.')

  const weekdays = pickDays(p.trainingDays, days.length)
  const phases = phasesFor(p)
  const now = env.now
  const priority = p.priorityMuscles.length ? ` con prioridad en ${p.priorityMuscles.map((m) => muscleLabel[m].toLowerCase()).join(' y ')}` : ''
  return {
    id: env.id('p-'), name: programName(goal, cycle), cycle, goal, goalText: goalLabel[goal] + priority, status: 'propuesto', startDate, weeks: 4,
    days, phases, schedule: buildSchedule(days, weekdays, startDate, 4),
    targets: targetsFor(days.length, p), recovery: recoveryFor(p), warnings, changes: [], edits: [], previousId, gymId: inv.gymId, gymName: inv.gymId && inv.gymName, createdAt: now, updatedAt: now,
  }
}

export const targetsFor = (daysPerWeek: number, p: Profile) => [
  `Completar al menos ${Math.ceil(daysPerWeek * 4 * 0.8)} de ${daysPerWeek * 4} sesiones.`,
  'Registrar peso y repeticiones en todas las series.',
  p.goals[0] === 'fuerza' ? 'Mejorar la carga en al menos dos ejercicios principales con técnica sólida.' : 'Llegar al tope del rango de repeticiones en al menos dos ejercicios.',
]
export const recoveryFor = (p: Profile) => [
  'Duerme entre 7 y 9 horas siempre que puedas.',
  'Deja pasar unas 48 horas antes de volver a cargar el mismo grupo muscular.',
  p.trainingDays.length >= 5 ? 'Con esta frecuencia, los días libres son descanso real: caminar o movilidad suave.' : 'En los días libres, camina o haz 10 minutos de movilidad.',
  'Si aparece dolor, detén el ejercicio y regístralo. Si persiste, consulta con un profesional sanitario.',
]
