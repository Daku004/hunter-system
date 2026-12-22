/** Resultados de referencia. Para aceptar un cambio de reglas a propósito: UPDATE_GOLDEN=1 npx vitest run golden */
process.env.TZ = 'UTC'
import 'fake-indexeddb/auto'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { db } from '@/storage/db'
import * as A from '@/storage/actions'
import * as G from '@/storage/arsenal'
import { alternatives } from '@hunter/core/training/selection'
import { GEAR } from '@hunter/core/data/equipment'
import { addDays } from '@hunter/core/lib/dates'
import { today } from '@/lib/env'
import { EX, MAP, profile } from '@hunter/core/testing/fixtures'
import { normalize, runCases } from '@hunter/core/testing/cases'

const T0 = Date.UTC(2026, 0, 5, 9)
let uuid = 0
beforeAll(() => { vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(() => `00000000-0000-4000-8000-${String(uuid++).padStart(12, '0')}` as ReturnType<typeof crypto.randomUUID>) })
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0) })
afterAll(() => { vi.useRealTimers() })
function golden(name: string, value: unknown) {
  const url = new URL(`../../../spec/golden/${name}.json`, import.meta.url)
  if (process.env.UPDATE_GOLDEN) writeFileSync(url, JSON.stringify(value) + '\n')
  expect(value).toEqual(JSON.parse(readFileSync(url, 'utf8')))
}
it('motor: mismos planes, informes, propuestas y recompensas', () => {
  golden('engine', Object.fromEntries(Object.entries(runCases()).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex').slice(0, 24)])))
})

/** Uso real de principio a fin a través de la base de datos. */
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })
it('acciones: un ciclo completo deja la misma base de datos', async () => {
  const tick = (min = 7) => vi.setSystemTime(Date.now() + min * 60_000), steps: string[] = []
  const by = <T,>(f: (x: T) => unknown[]) => (a: T, b: T) => { const p = JSON.stringify(f(a)), q = JSON.stringify(f(b)); return p < q ? -1 : p > q ? 1 : 0 }
  const dump = async (label: string) => {
    steps.push(label + ' ' + normalize({
      profile: await db.profile.toArray(), gyms: (await db.gyms.toArray()).sort(by((x) => [x.createdAt, x.name])), settings: await db.settings.toArray(),
      programs: (await db.programs.toArray()).sort(by((x) => [x.createdAt, x.cycle])), sessions: (await db.sessions.toArray()).sort(by((x) => [x.startedAt])), reports: (await db.reports.toArray()).sort(by((x) => [x.cycle])),
      goals: (await db.goals.toArray()).sort(by((x) => [x.createdAt])), checks: await db.checks.toArray(), xp: (await db.xp.toArray()).sort(by((x) => [x.at, x.date, x.kind, x.label, x.amount])), ach: await db.achievements.toArray(), temp: (await db.tempStatus.toArray()).length,
    }))
    tick()
  }
  const active = async () => (await db.programs.where('status').equals('activo').first())!
  const alt = async (id: string) => alternatives(MAP.get(id)!, EX, (await db.profile.get('me'))!, await A.activeInventory())[0]
  const work = async (sid: string, reps: number, share = 1) => { await A.patchSession(sid, (s) => s.entries.forEach((e, i) => e.sets.forEach((x, k) => { if (k < e.sets.length * share || !i) { x.weightKg ??= 20; x.reps = reps; x.done = true; x.rir = 2 } }))); tick(50) }
  const at = (d: string) => vi.setSystemTime(Date.parse(`${d}T17:00:00Z`))

  await A.saveProfile(profile({ trainingDays: [0, 2, 4], goals: ['hipertrofia'] })); tick()
  const g1 = await G.createGym('Principal', GEAR.map((g) => g.id)); tick()
  await db.profile.update('me', { unit: 'lb' }); const g2 = await G.createGym('Hotel', ['mancuernas', 'banco-ajustable', 'chest-press', 'leg-press', 'seated-row'], false); await db.profile.update('me', { unit: 'kg' }); tick()
  await G.activateGym(g1)
  const p1 = await A.proposeFresh(); await dump('propuesta'); await A.approveProgram(p1.id, today()); await dump('aprobado')

  let p = await active(), d0 = p.days[0]
  await A.updateItem(p.id, d0.id, d0.items[0].id, { weightKg: 42.5, weightSource: 'manual' }, 'Peso a mano.'); tick()
  await A.moveItem(p.id, d0.id, d0.items[1].id, 1, 'x'); tick()
  await A.addItem(p.id, d0.id, MAP.get('curl-biceps') ?? EX.at(-1)!); tick()
  await A.swapItem(p.id, p.days[1].id, p.days[1].items[0], await alt(p.days[1].items[0].exerciseId), 'x'); tick()
  await A.removeItem(p.id, p.days[1].id, p.days[1].items.at(-1)!.id, 'x'); await dump('editado')

  p = await active()
  let sid = await A.startSession(p, p.schedule[0]); await dump('empezada')
  let s = (await db.sessions.get(sid))!
  await A.replaceEntry(sid, s.entries[0].id, await alt(s.entries[0].exerciseId)); tick()
  await A.patchEntry(sid, s.entries[1].id, (e) => { e.sets[0] = { weightKg: 25, reps: 10, done: true, rir: 1 } })
  await A.replaceEntry(sid, s.entries[1].id, await alt(s.entries[1].exerciseId)); tick()
  await A.patchEntry(sid, s.entries[2].id, (e) => { e.discomfort = 'dolor' })
  await G.setTemp([(await db.gyms.get(g1))!.items[0].id], 'ocupada')
  await A.replaceEntry(sid, s.entries[2].id, await alt(s.entries[2].exerciseId))
  await A.addEntry(sid, EX[3]); await dump('sustituciones')
  await work(sid, 12); await A.finishSession(sid, { recovery: 4, notes: 'bien' }); await dump('terminada')
  await A.reviseSession(sid, (x) => { x.entries[0].sets.forEach((y) => { y.done = false }) }); await dump('corregida')
  await A.checkMission('recuperacion'); await A.saveGoal({ title: 'Diez sesiones', type: 'sesiones', target: 2 }); tick(); await A.saveGoal({ title: 'Libre', type: 'libre' }); tick()
  await A.completeGoal((await db.goals.toArray()).find((g) => g.type === 'libre')!.id); await dump('objetivos')

  sid = await A.startSession(p, p.schedule[1]); await A.discardSession(sid)
  await A.skipSlot(p.id, p.schedule[1].id, 'salud'); await A.moveSlot(p.id, p.schedule[2].id, addDays(p.schedule[2].date, 1)); await dump('calendario')
  await G.activateGym(g2)
  for (const [i, share] of [[2, 1], [3, 0.4], [4, 1], [5, 1]] as const) { p = await active(); at(p.schedule[i].date); sid = await A.startSession(p, p.schedule[i]); await work(sid, 15, share); await A.finishSession(sid, { recovery: 3, notes: '' }); if (i === 3) await G.activateGym(g1) }
  await dump('dos gimnasios')
  await A.changeWeekdays(await active(), [1, 3, 5]); await dump('días nuevos')
  for (let i = 6; i < 12; i++) { p = await active(); at(p.schedule[i].date); sid = await A.startSession(p, p.schedule[i]); await work(sid, i % 2 ? 14 : 9); await A.finishSession(sid, { notes: '' }) }
  tick(); const { next } = await A.evaluateCycle((await active()).id); await dump('evaluado')
  await A.toggleChange(next.id, next.changes[0].id, false); await dump('cambio rechazado')
  await A.approveProgram(next.id, addDays(today(), 1)); await dump('segundo ciclo')
  await A.rejectProgram((await A.proposeFresh()).id); await dump('rechazado')
  golden('actions', Object.fromEntries(steps.map((x) => { const i = x.indexOf(' {'); return [x.slice(0, i), JSON.parse(x.slice(i + 1))] })))
}, 60_000)
