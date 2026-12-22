/**
 * Casos de uso en este navegador: leen de IndexedDB, aplican las reglas del motor común y guardan.
 * Aquí no se decide ningún peso, serie ni recompensa. Las pantallas no escriben en la base directamente.
 */
import type { Entry, Exercise, PersonalGoal, PlanItem, Profile, Program, Scheduled, Session, Settings } from '@hunter/core/domain/schemas'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { inventoryOf, type Inventory } from '@hunter/core/arsenal/inventory'
import { computeRewards } from '@hunter/core/rpg/rewards'
import type { Snapshot } from '@hunter/core/stats/stats'
import * as Journal from '@hunter/core/rules/journal'
import * as Plan from '@hunter/core/rules/plan'
import * as Live from '@hunter/core/rules/session'
import type { World } from '@hunter/core/rules/world'
import { env } from '@/lib/env'
import { pushNotices } from '@/ui/noticeQueue'
import { db } from './db'

/** Inventario activo. Con `now`, descuenta además lo marcado como ocupado o averiado de forma temporal. */
export async function activeInventory(now = false): Promise<Inventory> {
  const id = (await db.settings.get('settings'))?.activeGymId
  return inventoryOf(id ? await db.gyms.get(id) : undefined, now ? { temp: await db.tempStatus.toArray(), now: Date.now() } : undefined)
}
export const allExercises = async (): Promise<Exercise[]> => [...BASE_EXERCISES, ...(await db.customExercises.toArray())]
export async function snapshot(): Promise<Snapshot> {
  const [profile, exercises, programs, sessions, reports, xp, checks, achievements, goals] = await Promise.all([
    db.profile.get('me'), allExercises(), db.programs.toArray(), db.sessions.toArray(), db.reports.toArray(), db.xp.toArray(), db.checks.toArray(), db.achievements.toArray(), db.goals.toArray(),
  ])
  return { profile, exercises, programs, sessions, reports, xp, checks, achievements, goals }
}
async function world(): Promise<World> {
  const profile = await db.profile.get('me')
  if (!profile) throw new Error('Primero configura tu perfil.')
  return { profile, exercises: await allExercises(), sessions: await db.sessions.toArray(), inventory: await activeInventory(), available: await activeInventory(true), env: env() }
}
export async function syncRewards() {
  const r = await db.transaction('rw', [db.profile, db.customExercises, db.programs, db.sessions, db.reports, db.xp, db.checks, db.achievements, db.goals], async () => {
    const out = computeRewards(await snapshot(), env())
    await db.xp.bulkPut(out.events); await db.achievements.bulkPut(out.achievements); await db.goals.bulkPut(out.goals)
    return out
  })
  pushNotices(r.notices)
}

// ── Perfil
export async function saveProfile(input: Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>) {
  const p = Journal.makeProfile(input, await db.profile.get('me'), env())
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
export const proposeFresh = async () => replaceProposal(Plan.freshProposal(await snapshot(), await activeInventory(), env()))
/** Cambia un plan de forma atómica. */
const onProgram = (id: string, fn: (p: Program) => Program) => db.programs.where('id').equals(id).modify((p, ref) => { ref.value = fn(p) })
export async function toggleChange(programId: string, changeId: string, accepted: boolean) {
  const ex = await allExercises()
  await onProgram(programId, (p) => Plan.toggleChange(p, changeId, accepted, ex, env()))
}
export async function approveProgram(id: string, startDate: string) {
  const profile = await db.profile.get('me')
  await db.transaction('rw', db.programs, db.sessions, async () => {
    await db.programs.bulkPut(Plan.approve(await db.programs.get(id), await db.programs.toArray(), await db.sessions.where('status').equals('activa').toArray(), profile, startDate, env()))
  })
  await syncRewards()
}
export async function rejectProgram(id: string) { await onProgram(id, (p) => Plan.reject(p, env())) }

export async function evaluateCycle(programId: string) {
  const out = Plan.evaluate(await snapshot(), programId, await activeInventory(), env())
  await db.reports.put(out.report)
  await replaceProposal(out.next)
  await syncRewards()
  return out
}

export async function updateItem(pid: string, dayId: string, itemId: string, patch: Partial<PlanItem>, text: string) {
  const ex = await allExercises()
  await onProgram(pid, (p) => Plan.updateItem(p, dayId, itemId, patch, text, ex, env()))
}
export async function removeItem(pid: string, dayId: string, itemId: string, name: string) {
  const ex = await allExercises()
  await onProgram(pid, (p) => Plan.removeItem(p, dayId, itemId, name, ex, env()))
}
export async function moveItem(pid: string, dayId: string, itemId: string, dir: -1 | 1, name: string) {
  const ex = await allExercises()
  await onProgram(pid, (p) => Plan.moveItem(p, dayId, itemId, dir, name, ex, env()))
}
export async function addItem(pid: string, dayId: string, ex: Exercise) {
  const w = await world()
  await onProgram(pid, (p) => Plan.addItem(p, dayId, ex, w))
}
export async function swapItem(pid: string, dayId: string, item: PlanItem, ex: Exercise, oldName: string) {
  const w = await world()
  await onProgram(pid, (p) => Plan.swapItem(p, dayId, item, ex, oldName, w))
}
export async function moveSlot(pid: string, slotId: string, date: string) {
  const ex = await allExercises()
  await onProgram(pid, (p) => Plan.moveSlot(p, slotId, date, ex, env()))
}
export async function skipSlot(pid: string, slotId: string, reason: Scheduled['skipped']) {
  const ex = await allExercises()
  await onProgram(pid, (p) => Plan.skipSlot(p, slotId, reason, ex, env()))
  await syncRewards()
}
export async function changeWeekdays(p: Program, weekdays: number[]) {
  const ex = await allExercises(), sessions = await db.sessions.toArray()
  await onProgram(p.id, (x) => Plan.changeWeekdays(x, sessions, weekdays, ex, env()))
}

// ── Sesiones
export async function startSession(program: Program, slot: Scheduled): Promise<string> {
  const w = await world()
  return db.transaction('rw', db.sessions, async () => {
    const open = Live.existingSession(await db.sessions.toArray(), program, slot)
    if (open) return open.id
    const s = Live.begin(program, slot, w)
    await db.sessions.add(s)
    return s.id
  })
}
const onSession = (id: string, fn: (s: Session) => Session) => db.sessions.where('id').equals(id).modify((s, ref) => { ref.value = fn(s) })
/** Guardado inmediato y atómico de cada cambio durante la sesión. */
export async function patchSession(id: string, fn: (s: Session) => void) {
  await db.sessions.where('id').equals(id).modify((s) => { fn(s); s.updatedAt = Date.now() })
}
export const patchEntry = (sid: string, eid: string, fn: (e: Entry) => void) => patchSession(sid, (s) => { const e = s.entries.find((x) => x.id === eid); if (e) fn(e) })

export async function replaceEntry(sid: string, eid: string, ex: Exercise): Promise<string> {
  const w = await world()
  let current = eid
  await onSession(sid, (s) => { const r = Live.replaceEntry(s, eid, ex, w); current = r.current; return r.session })
  return current
}
export async function addEntry(sid: string, ex: Exercise) {
  const w = await world()
  await onSession(sid, (s) => Live.addEntry(s, ex, w))
}
export async function finishSession(id: string, o: { recovery?: number; notes: string }) {
  const ex = await allExercises()
  const done = await db.transaction('rw', db.sessions, db.programs, async () => {
    const s = await db.sessions.get(id)
    if (!s || s.status !== 'activa') return false
    const r = Live.finish(s, await db.programs.get(s.programId), o, ex, env())
    await db.sessions.put(r.session)
    if (r.program) await db.programs.put(r.program)
    return true
  })
  if (!done) return
  // «Ocupada» solo tiene sentido mientras dura el entrenamiento.
  await db.tempStatus.filter((t) => t.status === 'ocupada').delete()
  await syncRewards()
}
export async function discardSession(id: string) { await db.sessions.delete(id) }
export async function reviseSession(id: string, fn: (s: Session) => void) {
  await onSession(id, (s) => Live.revise(s, env(), fn))
  await syncRewards()
}
/** Aparta un duplicado de los cálculos, o lo devuelve a ellos. La sesión no se borra. */
export async function excludeSession(id: string, excluded: boolean) {
  await onSession(id, (s) => Live.exclude(s, excluded, env()))
  await syncRewards()
}

// ── Misiones, objetivos y notas
export async function checkMission(missionId: string) { await db.checks.put(Journal.missionCheck(missionId, env())); await syncRewards() }
export async function saveGoal(g: Omit<PersonalGoal, 'id' | 'createdAt'>) { await db.goals.add(Journal.makeGoal(g, env())); await syncRewards() }
export async function completeGoal(id: string) { await db.goals.update(id, { achievedAt: Date.now() }); await syncRewards() }
export const deleteGoal = (id: string) => db.goals.delete(id)
export const saveNote = (text: string, id?: string, date?: string) => db.notes.put(Journal.makeNote(text, env(), id, date))
export const deleteNote = (id: string) => db.notes.delete(id)

export async function saveCustomExercise(ex: Exercise) { await db.customExercises.put(Journal.customExercise(ex)) }
export async function deleteCustomExercise(id: string) {
  Journal.assertExerciseFree(id, await db.programs.toArray(), await db.sessions.toArray())
  await db.customExercises.delete(id)
}
