import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, HunterDB } from '@/storage/db'
import * as A from '@/storage/actions'
import { createBackup, parseBackup, restoreBackup, undoRestore, wipeAll } from '@/storage/backup'
import { createGym } from '@/storage/arsenal'
import { GEAR } from '@hunter/core/data/equipment'
import { today } from '@/lib/env'
import { profile } from '@hunter/core/testing/fixtures'

const setup = async () => {
  await A.saveProfile(profile())
  await createGym('Gimnasio principal', GEAR.map((g) => g.id))
  const p = await A.proposeFresh()
  await A.approveProgram(p.id, today())
  return (await db.programs.get(p.id))!
}
const train = async () => {
  const p = (await db.programs.where('status').equals('activo').first())!
  const sid = await A.startSession(p, p.schedule[0])
  await A.patchSession(sid, (s) => s.entries.forEach((e) => e.sets.forEach((x) => { x.weightKg = 30; x.reps = 10; x.done = true })))
  return { p, sid }
}
describe('persistencia y casos de uso', () => {
  beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

  it('una sesión a medias sobrevive al cierre de la app', async () => {
    const p = await setup()
    const sid = await A.startSession(p, p.schedule[0])
    await A.patchEntry(sid, (await db.sessions.get(sid))!.entries[0].id, (e) => { e.sets[0] = { weightKg: 42.5, reps: 11, done: true, rir: 2 } })
    db.close()
    const again = new HunterDB(); const s = (await again.sessions.get(sid))!; again.close(); await db.open()
    expect(s.status).toBe('activa'); expect(s.entries[0].sets[0]).toMatchObject({ weightKg: 42.5, reps: 11, rir: 2 })
    expect(await A.startSession(p, p.schedule[1])).toBe(sid) // reanuda, no duplica
  })
  it('terminar calibra cargas, da XP una vez y conserva parciales', async () => {
    await setup(); const { p, sid } = await train()
    await A.finishSession(sid, { recovery: 4, notes: '' })
    expect((await db.sessions.get(sid))!.status).toBe('completada')
    const n = await db.xp.count(); expect(n).toBeGreaterThan(0)
    await A.finishSession(sid, { notes: '' }); await A.syncRewards(); expect(await db.xp.count()).toBe(n)
    expect((await db.programs.get(p.id))!.days[0].items.every((i) => i.weightSource === 'historial')).toBe(true)
  })
  it('evaluar propone sin sustituir; aprobar archiva el anterior', async () => {
    const p = await setup(); const { sid } = await train(); await A.finishSession(sid, { notes: '' })
    const { next, report } = await A.evaluateCycle(p.id)
    expect((await db.programs.get(p.id))!.status).toBe('activo'); expect(next.status).toBe('propuesto'); expect(report.completed).toBe(1)
    const c = next.changes[0]; await A.toggleChange(next.id, c.id, false); expect((await db.programs.get(next.id))!.changes[0].accepted).toBe(false)
    await A.approveProgram(next.id, today())
    expect((await db.programs.get(p.id))!.status).toBe('archivado'); expect((await db.programs.get(next.id))!.cycle).toBe(2)
    expect(await db.sessions.count()).toBe(1); expect(await db.reports.count()).toBe(1)
  })
  it('respaldo de ida y vuelta, validación y deshacer', async () => {
    await setup(); const { sid } = await train(); await A.finishSession(sid, { notes: 'ñ á' })
    const b = await createBackup(), json = JSON.stringify(b)
    await wipeAll(); expect(await db.profile.count()).toBe(0)
    await restoreBackup(parseBackup(json))
    expect({ ...(await createBackup()), exportedAt: '' }).toEqual({ ...b, exportedAt: '' })
    expect(() => parseBackup('{')).toThrow('JSON'); expect(() => parseBackup('{"app":"x"}')).toThrow('HUNTER')
    const bad = structuredClone(b); bad.data.sessions[0].entries[0].sets[0].weightKg = -5
    expect(() => parseBackup(JSON.stringify(bad))).toThrow('dañado')
    await db.notes.put({ id: 'n', date: today(), text: 'x', at: 1 }); await restoreBackup(b); expect(await db.notes.count()).toBe(0)
    await undoRestore(); expect(await db.notes.count()).toBe(1)
  })
  it('las ediciones manuales quedan registradas', async () => {
    const p = await setup(), d = p.days[0], i = d.items[0]
    await A.updateItem(p.id, d.id, i.id, { sets: 5, weightKg: 50, weightSource: 'manual' }, 'Prueba')
    const q = (await db.programs.get(p.id))!
    expect(q.days[0].items[0].sets).toBe(5); expect(q.edits.at(-1)).toMatchObject({ source: 'usuario', text: 'Prueba' })
  })
  it('no termina una sesión vacía', async () => {
    const p = await setup(); const sid = await A.startSession(p, p.schedule[0])
    await expect(A.finishSession(sid, { notes: '' })).rejects.toThrow('ninguna serie')
  })
})
