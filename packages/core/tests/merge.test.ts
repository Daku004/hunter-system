/** Combinación entre equipos: nada se pierde, nada se duplica y el orden no importa. */
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { clone, type Env } from '@hunter/core/env'
import type { Data } from '@hunter/core/transfer/units'
import { canon, isShared, join, SHARED, split, type Rec } from '@hunter/core/transfer/units'
import { fromBase64, fromBytes, sha256, toBase64, toBytes } from '@hunter/core/lib/bytes'
import { merge } from '@hunter/core/transfer/merge'
import { readPackage, writePackage, type Files, type Kind } from '@hunter/core/transfer/package'
import { newState, reborn, type SyncState } from '@hunter/core/transfer/sync'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { computeRewards } from '@hunter/core/rpg/rewards'
import { defaultEngine } from '@hunter/core/adaptation/ruleEngine'
import { gymFromTags, inventoryOf } from '@hunter/core/arsenal/inventory'
import * as Plan from '@hunter/core/rules/plan'
import { existingSession } from '@hunter/core/rules/session'
import { slotState } from '@hunter/core/training/schedule'
import { overview, type Snapshot } from '@hunter/core/stats/stats'
import { ENV, EX, active, profile, simulate } from '@hunter/core/testing/fixtures'

let tick = ENV.now
const env = (): Env => ({ ...ENV, now: (tick += 1000), today: '2026-01-20' })
class Device {
  data: Data; state: SyncState
  constructor(public name: string, data?: Data) {
    this.data = data ?? { profile: [], programs: [], sessions: [], reports: [], xp: [], checks: [], achievements: [], notes: [], goals: [], customExercises: [], settings: [], gyms: [], customGear: [] }
    this.state = newState(env(), name)
  }
  files(kind: Kind = 'transferencia', to?: Device): Files {
    const r = writePackage({ data: this.data, state: this.state, kind, device: { name: this.name, platform: 'test', appVersion: '1' }, env: env(), peerKnows: to && this.peers.get(to.name) })
    this.state = r.state
    return r.files
  }
  peers = new Map<string, Record<string, number>>()
  look(f: Files, answers = {}) { return merge(this, readPackage(f), answers, env()) }
  /** Importa; las preguntas se responden con `choose`. */
  take(f: Files, from: Device, choose: 'local' | 'file' = 'local') {
    const q = this.look(f).questions, answers = Object.fromEntries(q.map((x) => [x.id, (x.options.find((o) => o.value === choose) ?? x.options[0]).value]))
    const r = this.look(f, answers)
    expect(r.questions.map((x) => x.id)).toEqual(q.map((x) => x.id))
    this.data = r.data; this.state = r.state; this.peers.set(from.name, readPackage(f).knows)
    return r
  }
  shared() { return Object.fromEntries(SHARED.map((t) => [t, (this.data[t] as Rec[]).filter((r) => isShared(t, r)).map((r) => canon(r)).sort()])) }
}
function base(weeks = 1): Data {
  const p = profile({ limitations: { hombro: 1 }, avoidExercises: ['burpees'] }), program = active(p), gym = gymFromTags(ENV, ['mancuernas', 'banco', 'maquinas'])
  program.gymId = gym.id; program.gymName = gym.name
  return { profile: [p], programs: [program], sessions: simulate(program, () => ({ reps: 10 }), { weeks }).map((s) => ({ ...s, gymId: gym.id })), reports: [], xp: [{ id: 's:2026-01-05', date: '2026-01-05', amount: 100, kind: 'sesion', label: 'x', at: 50 }], checks: [], achievements: [{ id: 'despertar', at: 9 }], notes: [{ id: 'n1', date: '2026-01-05', text: 'hola', at: 1 }], goals: [{ id: 'g1', title: 'Meta', type: 'libre', createdAt: 1 }], customExercises: [{ ...EX[0], id: 'mio', name: 'Mío', custom: true }], settings: [{ ...DEFAULT_SETTINGS, activeGymId: gym.id }], gyms: [gym], customGear: [] }
}
/** Dos equipos ya enlazados y con los mismos datos. */
function pair(weeks = 1) {
  const a = new Device('pc', base(weeks)), b = new Device('movil')
  b.take(a.files(), a); a.take(b.files(), b)
  expect(b.shared()).toEqual(a.shared())
  return { a, b }
}
/** Se intercambian archivos hasta que ninguno tiene cambios. */
function settle(a: Device, b: Device, kind: Kind = 'transferencia') {
  a.take(b.files(kind, a), b); b.take(a.files(kind, b), a)
  expect(b.shared()).toEqual(a.shared())
  const again = a.look(b.files())
  expect([again.lines, again.questions]).toEqual([[], []])
}
const fresh = (d: Data, id: string, week = 2) => { const s = clone(simulate(d.programs[0], () => ({ reps: 9 }), { weeks: 4 }).find((x) => x.week === week)!); return { ...s, id, entries: s.entries.map((e) => ({ ...e, id: `${id}-${e.id}` })) } }

describe('piezas', () => {
  it('SHA-256, base64 y UTF-8 coinciden con Node', () => {
    for (const n of [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 1000, 100_001]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) & 255)
      expect(sha256(b)).toBe(createHash('sha256').update(b).digest('hex'))
      expect(toBase64(b)).toBe(Buffer.from(b).toString('base64')); expect(fromBase64(toBase64(b))).toEqual(b)
    }
    const t = 'áé ñ € 💪🏽 «x»'.repeat(3000)
    expect(Buffer.from(toBytes(t)).toString()).toBe(t); expect(fromBytes(toBytes(t))).toBe(t)
    expect(() => fromBytes(Uint8Array.of(0xc3))).toThrow(); expect(() => fromBytes(Uint8Array.of(0xff))).toThrow()
  })
  it('dividir y unir un registro no lo cambia', () => {
    const d = base(4); d.goals.push({ ...d.goals[0], id: 'g2', achievedAt: 4 }); d.sessions[0].excluded = true
    for (const t of SHARED) for (const r of d[t] as Rec[]) expect(canon(join(t, r.id, split(t, r)))).toBe(canon(r))
  })
})

describe('combinar', () => {
  it('un equipo vacío lo recibe todo, sin preguntas', () => {
    const { a, b } = pair()
    expect(b.state.hunterId).toBe(a.state.hunterId); expect(b.data.sessions).toHaveLength(3); expect(b.data.settings).toEqual([])
  })
  it('entrenar en uno y cambiar el plan en el otro conserva ambos', () => {
    const { a, b } = pair(), p = a.data.programs[0], it = p.days[0].items[0]
    b.data.sessions.push(fresh(b.data, 'nueva'))
    a.data.programs[0] = Plan.updateItem(p, p.days[0].id, it.id, { weightKg: 55, weightSource: 'manual' }, 'x', EX, env())
    const r = a.take(b.files(), b)
    expect(r.questions).toEqual([]); expect(r.lines).toEqual(['1 entrenamiento nuevo'])
    settle(a, b); expect(b.data.sessions).toHaveLength(4); expect(b.data.programs[0].days[0].items[0].weightKg).toBe(55)
  })
  it('un peso a mano gana al deducido; dos a mano se preguntan', () => {
    const { a, b } = pair(), set = (d: Device, weightKg: number, weightSource: 'manual' | 'historial') => { const p = d.data.programs[0]; d.data.programs[0] = Plan.updateItem(p, p.days[0].id, p.days[0].items[0].id, { weightKg, weightSource }, `a ${weightKg}`, EX, env()) }
    set(a, 50, 'manual'); set(b, 30, 'historial')
    const f = a.files(); expect(b.look(f).questions).toEqual([]); settle(a, b); expect(b.data.programs[0].days[0].items[0].weightKg).toBe(50)
    set(a, 60, 'manual'); set(b, 70, 'manual')
    const q = a.look(b.files()).questions
    expect(q).toHaveLength(1); expect(q[0].options.map((o) => o.text).join()).toMatch(/60.*70/s)
    const r = a.take(b.files(), b, 'file'); expect(a.data.programs[0].days[0].items[0].weightKg).toBe(70); expect(r.discarded[0].discarded).toContain('60')
    // Lo decidido viaja: el otro equipo no vuelve a preguntar.
    expect(b.look(a.files()).questions).toEqual([]); settle(a, b)
    expect(a.data.programs[0].edits.filter((e) => /a \d/.test(e.text))).toHaveLength(4)
  })
  it('máquinas distintas se unen, la misma se pregunta y editar gana a borrar', () => {
    const { a, b } = pair(), [x, y, z] = a.data.gyms[0].items
    const at = (d: Device, id: string) => d.data.gyms[0].items.find((i) => i.id === id)!
    a.data.gyms = clone(a.data.gyms); b.data.gyms = clone(b.data.gyms)
    at(a, x.id).maxKg = 90; at(b, y.id).maxKg = 45
    a.data.gyms[0].items = a.data.gyms[0].items.filter((i) => i.id !== z.id); at(b, z.id).notes = 'cable nuevo'
    const r = a.take(b.files(), b)
    expect(r.questions).toEqual([]); expect(r.notices.join()).toContain('se conserva')
    expect([at(a, x.id).maxKg, at(a, y.id).maxKg, at(a, z.id).notes]).toEqual([90, 45, 'cable nuevo']); settle(a, b)
    at(a, x.id).maxKg = 100; at(b, x.id).maxKg = 110
    expect(a.look(b.files()).questions.map((q) => q.title)).toEqual([x.name])
    a.take(b.files(), b, 'local'); settle(a, b); expect(at(b, x.id).maxKg).toBe(100)
  })
  it('un borrado se transmite, pero nunca el del historial', () => {
    const { a, b } = pair()
    a.data.notes = []; a.data.sessions = a.data.sessions.slice(1); a.data.customExercises = []
    const r = b.take(a.files(), a)
    expect(b.data.notes).toEqual([]); expect(b.data.customExercises).toEqual([]); expect(b.data.sessions).toHaveLength(3); expect(r.lines).toEqual(['1 ejercicio propio eliminado', '1 nota eliminada'])
    settle(a, b); expect(a.data.sessions).toHaveLength(3)
  })
  it('quitar un ejercicio del plan llega al otro equipo, salvo que allí se haya cambiado', () => {
    const { a, b } = pair(), p = a.data.programs[0], [x, y] = p.days[0].items, has = (d: Device, id: string) => d.data.programs[0].days[0].items.some((i) => i.id === id)
    a.data.programs = [Plan.removeItem(p, p.days[0].id, x.id, 'x', EX, env())]
    expect(b.take(a.files(), a).questions).toEqual([]); expect(has(b, x.id)).toBe(false); settle(a, b)
    a.data.programs = [Plan.removeItem(a.data.programs[0], p.days[0].id, y.id, 'y', EX, env())]
    b.data.programs = [Plan.updateItem(b.data.programs[0], p.days[0].id, y.id, { sets: 5 }, 'y', EX, env())]
    a.take(b.files(), b); expect(has(a, y.id)).toBe(true); settle(a, b)
  })
  it('un ejercicio propio borrado vuelve si el otro equipo lo entrenó', () => {
    const { a, b } = pair(), s = fresh(b.data, 'con-mio'); s.entries[0].exerciseId = 'mio'
    b.data.sessions.push(s); a.data.customExercises = []
    a.take(b.files(), b); expect(a.data.customExercises.map((e) => e.id)).toEqual(['mio']); settle(a, b)
  })
  it('la misma sesión corregida en dos sitios: por ejercicio, y pregunta si choca', () => {
    const { a, b } = pair()
    a.data.sessions = clone(a.data.sessions); b.data.sessions = clone(b.data.sessions)
    const s = (d: Device) => d.data.sessions.find((x) => x.id === base().sessions[0].id)!
    s(a).entries[0].sets[0].reps = 7; s(b).entries[1].sets[0].reps = 6
    expect(a.look(b.files()).questions).toEqual([]); settle(a, b)
    expect([s(b).entries[0].sets[0].reps, s(b).entries[1].sets[0].reps]).toEqual([7, 6])
    s(a).entries[0].sets[0].reps = 5; s(b).entries[0].sets[0].reps = 4
    const q = b.look(a.files()).questions; expect(q).toHaveLength(1); expect(q[0].options[0].text).toContain('× 4')
    b.take(a.files(), a, 'local'); settle(a, b); expect(s(a).entries[0].sets[0].reps).toBe(4)
  })
  it('dos sesiones del mismo día se conservan, se avisa y no inflan el cumplimiento', () => {
    const { a, b } = pair()
    a.data.sessions.push(fresh(a.data, 'uno')); b.data.sessions.push(fresh(b.data, 'dos'))
    const r = a.take(b.files(), b); expect(a.data.sessions).toHaveLength(5); expect(r.notices.join()).toContain('Se conservan todos')
    settle(a, b)
    const d = a.data, p = d.programs[0], ctx = { profile: d.profile[0], program: p, exercises: EX, env: ENV, today: '2026-02-01', inventory: inventoryOf(d.gyms[0]) }
    expect(defaultEngine.analyze({ ...ctx, sessions: d.sessions }).completed).toBe(4)
    const snap = (sessions: Data['sessions']): Snapshot => ({ ...d, profile: d.profile[0], exercises: EX, sessions })
    const sin = d.sessions.map((s) => (s.id === 'dos' ? { ...s, excluded: true } : s))
    expect(overview(snap(sin), '2026-02-01').workouts).toBe(4)
    const slot = p.schedule.find((x) => x.id === d.sessions.find((s) => s.id === 'dos')!.scheduledId)!
    expect(slotState(slot, sin, '2026-02-01')).toBe('completada'); expect(existingSession(sin, p, slot)?.id).toBe('uno')
    a.data.sessions = sin; settle(a, b); expect(b.data.sessions.find((s) => s.id === 'dos')?.excluded).toBe(true)
  })
  it('dos planes activos: eliges uno y el otro queda archivado', () => {
    const { a, b } = pair(), next = (d: Device, id: string) => { const p = d.data.programs[0]; d.data.programs = [{ ...p, status: 'archivado', endedAt: env().now }, { ...clone(p), id, name: id, cycle: 2, createdAt: env().now }] }
    next(a, 'plan-a'); next(b, 'plan-b')
    const f = b.files(), q = a.look(f).questions; expect(q.map((x) => x.id)).toEqual(['activo'])
    const r = a.look(f, { activo: 'plan-b' }); a.data = r.data; a.state = r.state
    expect(a.data.programs.map((p) => [p.id, p.status]).sort()).toEqual([[a.data.programs[0].id, 'archivado'], ['plan-a', 'archivado'], ['plan-b', 'activo']].sort())
    settle(a, b); expect(b.data.programs.filter((p) => p.status === 'activo').map((p) => p.id)).toEqual(['plan-b'])
  })
  it('limitaciones: se queda lo más restrictivo; quitar una en un solo sitio sí vale', () => {
    const { a, b } = pair(), edit = (d: Device, o: object) => { d.data.profile = [{ ...d.data.profile[0], ...o, updatedAt: env().now }] }
    edit(a, { limitations: {} }); b.take(a.files(), a); expect(b.data.profile[0].limitations).toEqual({}); settle(a, b)
    edit(a, { limitations: { rodilla: 1 }, avoidExercises: [] }); edit(b, { limitations: { rodilla: 2, codo: 1 } })
    const r = a.take(b.files(), b); expect(a.data.profile[0].limitations).toEqual({ rodilla: 2, codo: 1 }); expect(a.data.profile[0].avoidExercises).toEqual(['burpees']); expect(r.notices.join()).toContain('más restrictivas')
    settle(a, b)
    edit(a, { sessionMinutes: 45 }); edit(b, { alias: 'Otro' }); expect(a.look(b.files()).questions).toEqual([]); settle(a, b)
    edit(a, { sessionMinutes: 30 }); edit(b, { sessionMinutes: 90 }); expect(a.look(b.files()).questions).toHaveLength(1)
  })
  it('experiencia, logros, objetivos y notas', () => {
    const { a, b } = pair()
    a.data.xp.push({ id: 'k', date: '2026-01-06', amount: 50, kind: 'mision', label: 'k', at: 200 }); b.data.xp = [...b.data.xp, { id: 'k', date: '2026-01-06', amount: 100, kind: 'mision', label: 'k', at: 300 }]
    a.data.achievements = [...a.data.achievements, { id: 'z', at: 90 }]; b.data.achievements = [...b.data.achievements, { id: 'z', at: 80 }]
    a.data.goals = [{ ...a.data.goals[0], achievedAt: 70 }]; b.data.goals = [{ ...b.data.goals[0], title: 'Otra meta' }]
    a.data.notes = [{ ...a.data.notes[0], text: 'aquí' }]; b.data.notes = [{ ...b.data.notes[0], text: 'allí' }]
    a.take(b.files(), b)
    expect(a.data.xp.filter((x) => x.id === 'k')).toEqual([{ id: 'k', date: '2026-01-06', amount: 100, kind: 'mision', label: 'k', at: 200 }]); expect(a.data.achievements.find((x) => x.id === 'z')?.at).toBe(80)
    expect(a.data.goals[0]).toMatchObject({ title: 'Otra meta', achievedAt: 70 }); expect(a.data.notes.map((n) => n.text).sort()).toEqual(['allí', 'aquí']); settle(a, b)
    expect(computeRewards({ ...a.data, profile: a.data.profile[0], exercises: EX }, ENV).events.some((e) => e.id === 'k')).toBe(false)
  })
  it('un informe hecho sin todas las sesiones se recalcula en ambos', () => {
    const { a, b } = pair(3), d = a.data
    b.data.sessions = [...b.data.sessions, ...simulate(b.data.programs[0], () => ({ reps: 10 })).filter((s) => s.week === 4)]
    d.reports = [defaultEngine.analyze({ profile: d.profile[0], program: d.programs[0], sessions: d.sessions, exercises: EX, env: ENV, today: '2026-02-02', inventory: inventoryOf(d.gyms[0]) })]
    expect(d.reports[0].completed).toBe(9)
    const r = b.take(a.files(), a); expect(b.data.reports[0].completed).toBe(12); expect(r.notices.join()).toContain('recalculado')
    settle(a, b); expect(a.data.reports[0].completed).toBe(12)
  })
  it('las propuestas y la sesión abierta no viajan; con sesión abierta no se combina', () => {
    const { a, b } = pair()
    a.data.programs.push({ ...clone(a.data.programs[0]), id: 'prop', status: 'propuesto' }); a.data.sessions.push({ ...fresh(a.data, 'abierta'), status: 'activa' })
    b.take(a.files(), a); expect(b.data.programs).toHaveLength(1); expect(b.data.sessions).toHaveLength(3)
    expect(() => a.look(b.files())).toThrow(/sesión en curso/)
    a.data.sessions.pop(); b.data.sessions.push(fresh(b.data, 'otra'))
    const r = a.take(b.files(), b); expect(a.data.programs.map((p) => p.status)).toEqual(['activo']); expect(r.notices.join()).toContain('propuesta')
    const c = new Device('copia'); a.data.sessions.push({ ...fresh(a.data, 'abierta', 3), status: 'activa' }); expect(readPackage(a.files('respaldo')).data.sessions.some((s) => s.status === 'activa')).toBe(true); c.take(a.files('respaldo'), a); expect(c.data.sessions).toHaveLength(4)
  })
  it('incremental: solo lo que falta, y avisa si se perdió un archivo intermedio', () => {
    const { a, b } = pair(), note = (id: string) => a.data.notes.push({ id, date: '2026-01-07', text: id, at: 5 })
    note('n2'); const f1 = a.files('incremental', b), p1 = readPackage(f1)
    expect([p1.data.notes.length, p1.data.sessions.length, p1.data.programs.length]).toEqual([1, 0, 0])
    expect(f1['data/notes.json'].length * 5).toBeLessThan(a.files()['data/sessions.json'].length)
    // Exportar no confirma nada: el siguiente vuelve a incluirlo.
    note('n3'); expect(readPackage(a.files('incremental', b)).data.notes).toHaveLength(2)
    b.take(f1, a); a.take(b.files(), b); note('n4'); const f2 = a.files('incremental', b)
    const c = new Device('tablet', clone(b.data)); c.state = { ...reborn(b.state, env(), 'tablet'), knows: {} }
    expect(c.look(f2).gap).toBe(true); expect(b.look(f2).gap).toBe(false); b.take(f2, a); expect(b.shared()).toEqual(a.shared())
    const vacio = new Device('vacio'); a.data.sessions.push(fresh(a.data, 'suelta')); expect(() => vacio.look(a.files('incremental', b))).toThrow(/transferencia completa/)
  })
  it('volver a una copia anterior no confunde a los demás equipos', () => {
    const { a, b } = pair(), old = { data: clone(a.data), state: a.state }
    a.data.notes.push({ id: 'x1', date: '2026-01-07', text: 'uno', at: 5 }); b.take(a.files(), a)
    a.data = old.data; a.state = reborn(old.state, env(), 'pc')
    a.data.notes = [...a.data.notes, { id: 'x2', date: '2026-01-07', text: 'dos', at: 6 }]
    settle(a, b); expect(b.data.notes.map((n) => n.id).sort()).toEqual(['n1', 'x1', 'x2'])
  })
  it('tres equipos con cambios al azar llegan al mismo resultado en cualquier orden', () => {
    let k = 11; const rnd = (n: number) => (k = (k * 48271) % 2147483647) % n
    for (let round = 0; round < 20; round++) {
      const a = new Device('pc', base()), b = new Device('movil'), c = new Device('tablet'), all = [a, b, c]
      b.take(a.files(), a); c.take(a.files(), a)
      const ids = new Set(a.data.sessions.map((s) => s.id))
      for (let turn = 0; turn < 3; turn++) {
        for (const d of all) for (let n = 0; n < 3; n++) {
          const p = d.data.programs[0], day = p.days[rnd(p.days.length)], i = day.items[rnd(day.items.length)], g = (d.data.gyms = clone(d.data.gyms))[0], m = g.items[rnd(g.items.length)], id = `${d.name}-${round}-${turn}-${n}`
          const act = [
            () => { d.data.sessions = [...d.data.sessions, fresh(d.data, id, 2 + rnd(3))]; ids.add(id) },
            () => { d.data.programs = [Plan.updateItem(p, day.id, i.id, { weightKg: 20 + rnd(9), weightSource: 'manual' }, id, EX, env()), ...d.data.programs.slice(1)] },
            () => { d.data.programs = [Plan.removeItem(p, day.id, i.id, id, EX, env()), ...d.data.programs.slice(1)] },
            () => { d.data.programs = [Plan.moveItem(p, day.id, i.id, 1, id, EX, env()), ...d.data.programs.slice(1)] },
            () => { m.maxKg = 50 + rnd(5); m.minKg = 0 }, () => { g.items = g.items.filter((x) => x !== m) },
            () => { d.data.notes = d.data.notes.map((x) => (rnd(2) ? { ...x, text: id } : x)) }, () => { d.data.notes = d.data.notes.slice(1) },
            () => { d.data.sessions = clone(d.data.sessions); d.data.sessions[0].entries[0].sets[0].reps = rnd(20) },
            () => { d.data.profile = [{ ...d.data.profile[0], limitations: { rodilla: (1 + rnd(2)) as 1 | 2 }, sessionMinutes: 30 + rnd(60) }] },
          ][rnd(10)]
          if (day.items.length > 1 && g.items.length > 3) act()
        }
        const x = all[rnd(3)], y = all[rnd(3)]
        if (x !== y) y.take(x.files(), x, rnd(2) ? 'local' : 'file')
      }
      // Rondas completas: cada uno pasa su archivo a los otros dos, en orden distinto cada vez.
      for (let r = 0; r < 3; r++) for (const x of [...all].sort(() => rnd(3) - 1)) for (const y of all) if (x !== y) y.take(x.files(), x)
      expect(b.shared()).toEqual(a.shared()); expect(c.shared()).toEqual(a.shared())
      expect(new Set(a.data.sessions.map((s) => s.id))).toEqual(ids)
      for (const x of all) for (const y of all) if (x !== y) expect(y.look(x.files()).lines).toEqual([])
    }
  }, 40_000)
})

describe('archivo dañado o ajeno', () => {
  const { a } = pair(), good = a.files(), change = (path: string, fn: (j: never) => unknown): Files => {
    const f = { ...good, [path]: toBytes(JSON.stringify(fn(JSON.parse(fromBytes(good[path])) as never))) }, m = JSON.parse(fromBytes(f['manifest.json']))
    m.files = Object.entries(f).filter(([p]) => p !== 'manifest.json').map(([p, b]) => ({ path: p, bytes: b.length, sha256: sha256(b) }))
    return { ...f, 'manifest.json': toBytes(JSON.stringify(m)) }
  }
  const head = (o: object): Files => ({ ...good, 'manifest.json': toBytes(JSON.stringify({ ...JSON.parse(fromBytes(good['manifest.json'])), ...o })) })
  it.each<[string, () => Files, RegExp]>([
    ['sin manifiesto', () => { const { 'manifest.json': _, ...f } = good; return f }, /no es de HUNTER/],
    ['de otra aplicación', () => head({ format: 'otro' }), /no es de HUNTER/],
    ['de una versión futura', () => head({ formatVersion: 9 }), /más reciente/], ['con esquema futuro', () => head({ schemaVersion: 99 }), /más reciente/],
    ['un byte cambiado', () => { const b = good['data/sessions.json'].slice(); b[40] ^= 1; return { ...good, 'data/sessions.json': b } }, /dañado/],
    ['falta una parte', () => { const { 'data/gyms.json': _, ...f } = good; return f }, /dañado/],
    ['una parte de más', () => ({ ...good, 'data/otra.json': toBytes('[]') }), /dañado/],
    ['un dato imposible', () => change('data/sessions.json', (l: Data['sessions']) => l.map((s) => ({ ...s, date: 'ayer' }))), /dañado/],
    ['un dato repetido', () => change('data/notes.json', (l: Data['notes']) => [...l, ...l]), /dañado/],
    ['sin una marca', () => change('data/sync.json', (l: unknown[]) => l.slice(1)), /dañado/],
    ['una marca sin dato', () => change('data/sync.json', (l: object[]) => [...l, { ...l[0], id: 'zzz' }]), /dañado/],
    ['una marca que nadie conoce', () => change('data/sync.json', (l: object[]) => [{ ...l[0], v: { 'pc-falso': 7 } }, ...l.slice(1)]), /dañado/],
    ['sesiones sin su plan', () => change('data/sessions.json', (l: Data['sessions']) => l.map((s) => ({ ...s, programId: 'nada' }))), /no contiene/],
  ])('%s', (_, make, msg) => { expect(() => new Device('x').look(make())).toThrow(msg) })
  it('las fotos viajan aparte, sin repetir, y vuelven iguales', () => {
    const { a: d, b } = pair(), photo = `data:image/jpeg;base64,${toBase64(Uint8Array.from({ length: 500 }, (_, i) => i & 255))}`
    d.data.customExercises = [{ ...d.data.customExercises[0], photo }]; d.data.gyms = clone(d.data.gyms); d.data.gyms[0].items[0].photo = photo
    const f = d.files(); expect(Object.keys(f).filter((x) => x.startsWith('media/'))).toHaveLength(1); expect(fromBytes(f['data/gyms.json'])).not.toContain('base64')
    b.take(f, d); expect(b.data.customExercises[0].photo).toBe(photo); expect(b.shared()).toEqual(d.shared())
  })
})
