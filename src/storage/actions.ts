/** Casos de uso: cada acción valida, guarda y deja constancia. Las pantallas no escriben en la base directamente. */
import type { Entry, Exercise, PersonalGoal, PlanItem, Profile, Program, Scheduled, Session, SetLog, Settings } from '@/domain/schemas'
import { exerciseSchema, profileSchema } from '@/domain/schemas'
import { BASE_EXERCISES } from '@/data/exercises'
import { applyChanges, defaultEngine } from '@/adaptation/ruleEngine'
import { gearFor, inventoryOf, loadSpec, type Inventory } from '@/arsenal/inventory'
import { doneSets, knownWeights, lastWorkingWeight, machineBound } from '@/adaptation/performance'
import { dose, focusOf, generateProgram } from '@/training/generator'
import { estimateWeight, resolveItem } from '@/training/load'
import { buildSchedule, pickDays, remapWeekdays } from '@/training/schedule'
import { computeRewards } from '@/rpg/rewards'
import { pushNotices } from '@/rpg/notices'
import type { Snapshot } from '@/stats/stats'
import { today } from '@/lib/dates'
import { uid } from '@/lib/id'
import { db, DEFAULT_SETTINGS } from './db'

/** Inventario activo. Con `now`, descuenta además lo marcado como ocupado o averiado de forma temporal. */
export async function activeInventory(now = false): Promise<Inventory> {
  const id = (await db.settings.get('settings'))?.activeGymId
  return inventoryOf(id ? await db.gyms.get(id) : undefined, now ? await db.tempStatus.toArray() : [])
}
export const allExercises = async (): Promise<Exercise[]> => [...BASE_EXERCISES, ...(await db.customExercises.toArray())]
export async function snapshot(): Promise<Snapshot> {
  const [profile, exercises, programs, sessions, reports, xp, checks, achievements, goals] = await Promise.all([
    db.profile.get('me'), allExercises(), db.programs.toArray(), db.sessions.toArray(), db.reports.toArray(), db.xp.toArray(), db.checks.toArray(), db.achievements.toArray(), db.goals.toArray(),
  ])
  return { profile, exercises, programs, sessions, reports, xp, checks, achievements, goals }
}
export async function syncRewards() {
  const r = await db.transaction('rw', [db.profile, db.customExercises, db.programs, db.sessions, db.reports, db.xp, db.checks, db.achievements, db.goals], async () => {
    const out = computeRewards(await snapshot(), today())
    await db.xp.bulkPut(out.events); await db.achievements.bulkPut(out.achievements); await db.goals.bulkPut(out.goals)
    return out
  })
  pushNotices(r.notices)
}

// ── Perfil
export async function saveProfile(input: Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>) {
  const old = await db.profile.get('me')
  const p = profileSchema.parse({ ...input, id: 'me', createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() })
  await db.profile.put(p)
  return p
}
export async function saveSettings(patch: Partial<Settings>) {
  await db.settings.put({ ...DEFAULT_SETTINGS, ...(await db.settings.get('settings')), ...patch, id: 'settings' })
}

// ── Programas
async function replaceProposal(p: Program) {
  await db.transaction('rw', db.programs, async () => {
    await db.programs.where('status').equals('propuesto').delete()
    await db.programs.put(p)
  })
  return p
}
/** Propuesta desde cero a partir del perfil, conservando cargas ya conocidas. */
export async function proposeFresh() {
  const d = await snapshot(), inventory = await activeInventory()
  if (!d.profile) throw new Error('Primero configura tu perfil.')
  const real = d.programs.filter((p) => p.status === 'activo' || p.status === 'archivado')
  const last = [...real].sort((a, b) => b.cycle - a.cycle)[0]
  return replaceProposal(generateProgram({ profile: d.profile, exercises: d.exercises, inventory, startDate: today(), cycle: (last?.cycle ?? 0) + 1, previousId: last?.id, knownWeights: knownWeights(d.sessions, new Map(d.exercises.map((e) => [e.id, e])), inventory.gymId) }))
}
export async function toggleChange(programId: string, changeId: string, accepted: boolean) {
  const exercises = await allExercises()
  await db.programs.where('id').equals(programId).modify((p) => {
    p.changes = p.changes.map((c) => (c.id === changeId ? { ...c, accepted } : c))
    const r = applyChanges(p.baseDays ?? p.days, p.basePhases ?? p.phases, p.changes, exercises)
    p.days = r.days; p.phases = r.phases; p.updatedAt = Date.now()
  })
}
export async function approveProgram(id: string, startDate: string) {
  const profile = await db.profile.get('me')
  await db.transaction('rw', db.programs, db.sessions, async () => {
    const p = await db.programs.get(id)
    if (!p || !profile || p.status !== 'propuesto') throw new Error('Esta propuesta ya no está disponible.')
    if (await db.sessions.where('status').equals('activa').count()) throw new Error('Termina la sesión en curso antes de cambiar de plan.')
    const now = Date.now()
    await db.programs.where('status').equals('activo').modify({ status: 'archivado', endedAt: now, updatedAt: now })
    await db.programs.put({ ...p, status: 'activo', startDate, schedule: buildSchedule(p.days, pickDays(profile.trainingDays, p.days.length), startDate, p.weeks), approvedAt: now, updatedAt: now })
  })
  await syncRewards()
}
export async function rejectProgram(id: string) { await db.programs.update(id, { status: 'rechazado', updatedAt: Date.now() }) }

/** Genera el informe y la propuesta. El plan actual sigue activo hasta que el usuario apruebe el nuevo. */
export async function evaluateCycle(programId: string) {
  const d = await snapshot()
  const program = d.programs.find((p) => p.id === programId)
  if (!d.profile || !program) throw new Error('No se encontró el ciclo a evaluar.')
  if (d.sessions.some((s) => s.status === 'activa')) throw new Error('Termina la sesión en curso antes de evaluar el ciclo.')
  const ctx = { profile: d.profile, program, sessions: d.sessions, exercises: d.exercises, today: today(), inventory: await activeInventory(), previousReport: d.reports.find((r) => r.programId === program.previousId) }
  const report = defaultEngine.analyze(ctx)
  const next = defaultEngine.propose(ctx, report)
  await db.reports.put(report)
  await replaceProposal(next)
  await syncRewards()
  return { report, next }
}

/** Edita un plan dejando registro para interpretar bien los resultados. */
async function editProgram(id: string, text: string, fn: (p: Program) => void) {
  const map = new Map((await allExercises()).map((e) => [e.id, e]))
  await db.programs.where('id').equals(id).modify((p) => {
    fn(p)
    p.days = p.days.map((d) => ({ ...d, focus: focusOf(d.items, map) }))
    // En una propuesta la edición manual pasa a ser la nueva base: los cambios ya aplicados quedan fijados.
    if (p.status === 'propuesto' && p.baseDays) { p.baseDays = undefined; p.basePhases = undefined; p.changes = p.changes.filter((c) => c.accepted) }
    p.edits = [...p.edits, { at: Date.now(), source: 'usuario', text }]
    p.updatedAt = Date.now()
  })
}
export const updateItem = (pid: string, dayId: string, itemId: string, patch: Partial<PlanItem>, text: string) =>
  editProgram(pid, text, (p) => { p.days = p.days.map((d) => (d.id === dayId ? { ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) } : d)) })
export const removeItem = (pid: string, dayId: string, itemId: string, name: string) =>
  editProgram(pid, `Eliminado: ${name}.`, (p) => { p.days = p.days.map((d) => (d.id === dayId ? { ...d, items: d.items.filter((i) => i.id !== itemId) } : d)) })
export const moveItem = (pid: string, dayId: string, itemId: string, dir: -1 | 1, name: string) =>
  editProgram(pid, `Cambiado el orden de ${name}.`, (p) => {
    const d = p.days.find((x) => x.id === dayId)!, i = d.items.findIndex((x) => x.id === itemId), j = i + dir
    if (j >= 0 && j < d.items.length) [d.items[i], d.items[j]] = [d.items[j], d.items[i]]
  })
async function newItem(ex: Exercise, role: PlanItem['role']): Promise<PlanItem> {
  const profile = (await db.profile.get('me'))!
  const d = dose(ex, profile.goals[0], role, profile), inv = await activeInventory()
  const known = lastWorkingWeight(ex, await db.sessions.toArray(), inv.gymId)
  const w = known ?? estimateWeight(ex, profile, d.repMax, inv)
  return { id: uid('i-'), exerciseId: ex.id, role, ...d, weightKg: w, weightSource: known ? 'historial' : w ? 'estimado' : 'por-calibrar', note: '' }
}
export async function addItem(pid: string, dayId: string, ex: Exercise) {
  const item = await newItem(ex, 'accesorio')
  await editProgram(pid, `Añadido: ${ex.name}.`, (p) => { p.days = p.days.map((d) => (d.id === dayId ? { ...d, items: [...d.items, item] } : d)) })
}
export async function swapItem(pid: string, dayId: string, item: PlanItem, ex: Exercise, oldName: string) {
  const it = await newItem(ex, item.role)
  await editProgram(pid, `${oldName} cambiado por ${ex.name}.`, (p) => { p.days = p.days.map((d) => (d.id === dayId ? { ...d, items: d.items.map((i) => (i.id === item.id ? { ...it, sets: item.sets } : i)) } : d)) })
}
export const moveSlot = (pid: string, slotId: string, date: string) =>
  editProgram(pid, `Sesión reprogramada al ${date}.`, (p) => { p.schedule = p.schedule.map((s) => (s.id === slotId ? { ...s, date, skipped: undefined } : s)) })
export async function skipSlot(pid: string, slotId: string, reason: Scheduled['skipped']) {
  await editProgram(pid, reason ? `Sesión omitida (${reason === 'salud' ? 'salud o recuperación' : 'otro motivo'}).` : 'Sesión recuperada.', (p) => { p.schedule = p.schedule.map((s) => (s.id === slotId ? { ...s, skipped: reason } : s)) })
  await syncRewards()
}
export async function changeWeekdays(p: Program, weekdays: number[]) {
  const sessions = await db.sessions.toArray()
  await editProgram(p.id, 'Días de entrenamiento actualizados.', (x) => { x.schedule = remapWeekdays(x, sessions, weekdays, today()) })
}

// ── Sesiones
const blankSets = (n: number, w: number | null): SetLog[] => Array.from({ length: n }, () => ({ weightKg: w, reps: null, done: false }))
/** Copia del equipo usado: sobrevive aunque el inventario cambie o se borre. */
const gearSnap = (ex: Exercise | undefined, inv: Inventory, unit: Profile['unit']): Pick<Entry, 'gear' | 'unit'> => {
  const g = ex && gearFor(ex, inv)
  return g?.length ? { gear: g.map((i) => ({ itemId: i.id, name: i.name })), unit: loadSpec(ex!, unit, inv).unit } : { gear: undefined, unit: undefined }
}
/** Equipo libre ahora mismo; si solo hay equipo ocupado, el del inventario. */
async function gearNow(ex: Exercise) {
  const u = (await db.profile.get('me'))?.unit ?? 'kg', now = await activeInventory(true)
  return gearSnap(ex, gearFor(ex, now) ? now : await activeInventory(), u)
}
const mkEntry = (item: PlanItem, t: ReturnType<typeof resolveItem>, gear: Pick<Entry, 'gear' | 'unit'>): Entry =>
  ({ id: uid('e-'), exerciseId: item.exerciseId, itemId: item.id, target: t, sets: blankSets(t.sets, t.weightKg), notes: '', discomfort: 'ninguna', ...gear })

export async function startSession(program: Program, slot: Scheduled): Promise<string> {
  const map = new Map((await allExercises()).map((e) => [e.id, e]))
  const unit = (await db.profile.get('me'))!.unit, inv = await activeInventory(), history = await db.sessions.toArray()
  /** En otro gimnasio, los kilos de máquinas y poleas del plan no valen: se usa el último registro de allí o se calibra. */
  const local = (i: PlanItem): PlanItem => {
    const ex = map.get(i.exerciseId)
    return ex && machineBound(ex) && program.gymId && inv.gymId && program.gymId !== inv.gymId ? { ...i, weightKg: lastWorkingWeight(ex, history, inv.gymId) } : i
  }
  return db.transaction('rw', db.sessions, async () => {
    const open = await db.sessions.where('status').equals('activa').first()
    if (open) return open.id
    const existing = await db.sessions.where('scheduledId').equals(slot.id).filter((s) => s.programId === program.id).first()
    if (existing) return existing.id
    const day = program.days.find((d) => d.id === slot.dayId)!, phase = program.phases.find((p) => p.week === slot.week)!
    const s: Session = {
      id: uid('s-'), programId: program.id, scheduledId: slot.id, dayId: day.id, dayName: day.name, week: slot.week, phase: phase.phase, date: today(), gymId: inv.gymId, gymName: inv.gymId && inv.gymName,
      status: 'activa', startedAt: Date.now(), notes: '', updatedAt: Date.now(), entries: day.items.map((i) => mkEntry(i, resolveItem(local(i), phase, map.get(i.exerciseId), unit, inv), gearSnap(map.get(i.exerciseId), inv, unit))),
    }
    await db.sessions.add(s)
    return s.id
  })
}
/** Guardado inmediato y atómico de cada cambio durante la sesión. */
export async function patchSession(id: string, fn: (s: Session) => void) {
  await db.sessions.where('id').equals(id).modify((s) => { fn(s); s.updatedAt = Date.now() })
}
export const patchEntry = (sid: string, eid: string, fn: (e: Entry) => void) => patchSession(sid, (s) => { const e = s.entries.find((x) => x.id === eid); if (e) fn(e) })

/**
 * Sustituye un ejercicio solo en esta sesión. El original nunca se pierde: queda en `replacedId`
 * y, si ya tenía series hechas, se conserva entero y el nuevo ocupa las series que faltaban.
 */
export async function replaceEntry(sid: string, eid: string, ex: Exercise): Promise<string> {
  const it = await newItem(ex, 'accesorio'), gear = await gearNow(ex)
  let current = eid
  await patchSession(sid, (s) => {
    const i = s.entries.findIndex((x) => x.id === eid), e = s.entries[i]
    if (!e) throw new Error('Ese ejercicio ya no está en la sesión.')
    const range = { repMin: it.repMin, repMax: it.repMax, weightKg: it.weightKg }
    const done = doneSets(e).length
    // Con series hechas o dolor registrado, el original se queda en la sesión como dato para la evaluación.
    if (done || e.discomfort === 'dolor') {
      const left = Math.max(1, e.target.sets - done)
      e.sets = done ? e.sets.filter((x) => x.done) : e.sets.slice(0, 1); e.cut = true
      current = uid('e-')
      s.entries.splice(i + 1, 0, { id: current, exerciseId: ex.id, replacedId: e.exerciseId, target: { ...e.target, ...range, sets: left }, sets: blankSets(left, it.weightKg), notes: '', discomfort: 'ninguna', ...gear })
      return
    }
    e.replacedId = e.replacedId ?? e.exerciseId
    if (e.replacedId === ex.id) e.replacedId = undefined
    e.exerciseId = ex.id; Object.assign(e, gear); e.discomfort = 'ninguna'
    e.target = { ...e.target, ...range }
    e.sets = blankSets(e.target.sets, it.weightKg)
  })
  return current
}
export async function addEntry(sid: string, ex: Exercise) {
  const it = await newItem(ex, 'accesorio'), gear = await gearNow(ex)
  await patchSession(sid, (s) => {
    const rir = s.entries[0]?.target.rir ?? 2
    s.entries.push({ id: uid('e-'), exerciseId: ex.id, target: { sets: it.sets, repMin: it.repMin, repMax: it.repMax, weightKg: it.weightKg, restSec: it.restSec, rir }, sets: blankSets(it.sets, it.weightKg), notes: '', discomfort: 'ninguna', ...gear })
  })
}
/** Completa = al menos el 80 % de las series y algo hecho en cada ejercicio (los que se pararon por dolor no cuentan). */
export function sessionStatus(s: Session): 'completada' | 'parcial' {
  const list = s.entries.filter((e) => e.discomfort !== 'dolor')
  const planned = (e: Entry) => (e.cut ? doneSets(e).length : e.target.sets)
  const target = list.reduce((a, e) => a + planned(e), 0), done = list.reduce((a, e) => a + Math.min(planned(e), doneSets(e).length), 0)
  return list.length > 0 && list.every((e) => doneSets(e).length) && done >= target * 0.8 ? 'completada' : 'parcial'
}
export async function finishSession(id: string, o: { recovery?: number; notes: string }) {
  const s = await db.sessions.get(id)
  if (!s || s.status !== 'activa') return
  if (!s.entries.some((e) => doneSets(e).length || e.discomfort === 'dolor')) throw new Error('No hay ninguna serie completada. Registra una o descarta la sesión.')
  // Una sesión olvidada abierta no debe inflar el tiempo total.
  const map = new Map((await allExercises()).map((e) => [e.id, e]))
  const end = Date.now() - s.updatedAt > 3 * 3600_000 ? s.updatedAt : Date.now()
  await db.transaction('rw', db.sessions, db.programs, async () => {
    await db.sessions.update(id, { status: sessionStatus(s), finishedAt: Math.max(end, s.startedAt), recovery: o.recovery, notes: o.notes, updatedAt: Date.now() })
    if (s.phase === 'recuperacion') return
    await db.programs.where('id').equals(s.programId).modify((p) => {
      for (const e of s.entries) {
        const kg = Math.max(0, ...doneSets(e).map((x) => x.weightKg ?? 0))
        if (!e.itemId || e.replacedId || !kg || (machineBound(map.get(e.exerciseId)) && p.gymId !== s.gymId)) continue
        for (const d of p.days) for (const i of d.items) if (i.id === e.itemId && (i.weightSource === 'por-calibrar' || i.weightSource === 'estimado')) {
          i.weightKg = kg; i.weightSource = 'historial'
          p.edits = [...p.edits, { at: Date.now(), source: 'sistema', text: `Carga de referencia tomada de tu sesión: ${map.get(e.exerciseId)?.name ?? 'ejercicio propio'}.` }]
        }
      }
    })
  })
  // «Ocupada» solo tiene sentido mientras dura el entrenamiento.
  await db.tempStatus.filter((t) => t.status === 'ocupada').delete()
  await syncRewards()
}
export async function discardSession(id: string) { await db.sessions.delete(id) }
/** Corrige una sesión ya terminada: vuelve a calcular su estado. */
export async function reviseSession(id: string, fn: (s: Session) => void) {
  await patchSession(id, (s) => { fn(s); if (s.status !== 'activa') s.status = sessionStatus(s) })
  await syncRewards()
}

// ── Misiones, objetivos y notas
export async function checkMission(missionId: string) {
  const date = today()
  await db.checks.put({ id: `${date}:${missionId}`, date, missionId, at: Date.now() })
  await syncRewards()
}
export async function saveGoal(g: Omit<PersonalGoal, 'id' | 'createdAt'>) { await db.goals.add({ ...g, id: uid('g-'), createdAt: Date.now() }); await syncRewards() }
export async function completeGoal(id: string) { await db.goals.update(id, { achievedAt: Date.now() }); await syncRewards() }
export const deleteGoal = (id: string) => db.goals.delete(id)
export const saveNote = (text: string, id?: string, date = today()) => db.notes.put({ id: id ?? uid('n-'), date, text: text.slice(0, 4000), at: Date.now() })
export const deleteNote = (id: string) => db.notes.delete(id)

export async function saveCustomExercise(ex: Exercise) { await db.customExercises.put(exerciseSchema.parse({ ...ex, custom: true })) }
export async function deleteCustomExercise(id: string) {
  if (await db.programs.filter((p) => (p.status === 'activo' || p.status === 'propuesto') && p.days.some((d) => d.items.some((i) => i.exerciseId === id))).count()) throw new Error('Está en tu plan actual. Cámbialo o elimínalo del plan primero.')
  if (await db.sessions.filter((s) => s.entries.some((e) => e.exerciseId === id)).count()) throw new Error('Tiene series registradas y se conserva para no perder tu historial.')
  await db.customExercises.delete(id)
}
