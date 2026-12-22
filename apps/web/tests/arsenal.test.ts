import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { GEAR, GEAR_MAP, NEEDS, needsOf } from '@hunter/core/data/equipment'
import { exercisesWith, fitLoad, gearFor, gymFromIds, inventoryOf, loadSpec, planGaps } from '@hunter/core/arsenal/inventory'
import { alternatives, matchLevel } from '@hunter/core/training/selection'
import { generateProgram } from '@hunter/core/training/generator'
import { comparable, performances, findRecords } from '@hunter/core/adaptation/performance'
import { RuleEngine } from '@hunter/core/adaptation/ruleEngine'
import { GOALS, gearSchema } from '@hunter/core/domain/schemas'
import { db, HunterDB } from '@/storage/db'
import { withArsenal } from '@hunter/core/transfer/backup'
import { sessionStatus } from '@hunter/core/rules/session'
import * as A from '@/storage/actions'
import * as G from '@/storage/arsenal'
import { createBackup, parseBackup, restoreBackup } from '@/storage/backup'
import { fromUnit } from '@hunter/core/lib/units'
import { resolveItem } from '@hunter/core/training/load'
import { today } from '@/lib/env'
import { ENV, EX, MAP, active, profile, simulate } from '@hunter/core/testing/fixtures'

const inv = (ids: string[]) => inventoryOf(gymFromIds(ENV, 'Prueba', ids))
const ALL = GEAR.map((g) => g.id)
const plan = (ids: string[], o = {}) => generateProgram({ profile: profile(o), exercises: EX, env: ENV, inventory: inv(ids), startDate: '2026-01-05', cycle: 1 })
const used = (p: { days: { items: { exerciseId: string }[] }[] }) => p.days.flatMap((d) => d.items.map((i) => MAP.get(i.exerciseId)!))

describe('catálogo de equipamiento', () => {
  it('tiene fichas válidas, únicas y con todos los equipos pedidos', () => {
    expect(new Set(ALL).size).toBe(ALL.length)
    for (const g of GEAR) expect(gearSchema.safeParse(g).success, g.id).toBe(true)
    const alias = GEAR.map((g) => g.alias)
    for (const a of ['Chest Press', 'Incline Chest Press', 'Pec Deck', 'Lat Pulldown', 'Seated Row', 'Leg Press', 'Hack Squat', 'Leg Extension', 'Seated Leg Curl', 'Lying Leg Curl', 'Leg Adduction', 'Leg Abduction', 'Hip Thrust Machine', 'Calf Raise', 'Shoulder Press', 'Assisted Pull-Up', 'Assisted Dip', 'Biceps Curl Machine', 'Triceps Extension Machine', 'Cable Crossover', 'Adjustable Cable Machine', 'High Pulley', 'Low Pulley', 'Triceps Pulldown Station', 'Smith Machine', 'Squat Rack', 'Power Rack', 'Treadmill', 'Rowing Machine', 'Triceps Rope', 'V-Bar', 'Ankle Strap', 'Lifting Straps']) expect(alias).toContain(a)
  })
  it('cada máquina y cada equipo de cardio tiene al menos un ejercicio', () => {
    for (const g of GEAR.filter((x) => ['maquinas', 'poleas', 'cardio'].includes(x.category))) expect(exercisesWith(g, EX).length, g.id).toBeGreaterThan(0)
  })
  it('los requisitos apuntan a equipos y ejercicios que existen, y ninguno con equipo queda sin requisitos', () => {
    for (const [e, n] of Object.entries(NEEDS)) { expect(MAP.has(e), e).toBe(true); for (const id of n.flat()) expect(GEAR_MAP.has(id), id).toBe(true) }
    for (const e of EX) if (e.equipment.length) expect(needsOf(e).length, e.id).toBeGreaterThan(0)
  })
})

describe('inventario y cargas', () => {
  it('exige todos los elementos y descarta lo averiado u ocupado', () => {
    const g = gymFromIds(ENV, 'X', ['barra-olimpica', 'discos', 'banco-plano']), press = MAP.get('press-banca')!
    expect(gearFor(press, inventoryOf(g))).toBeNull()
    const full = gymFromIds(ENV, 'X', ['barra-olimpica', 'discos', 'banco-plano', 'squat-rack'])
    expect(gearFor(press, inventoryOf(full))).toHaveLength(4)
    expect(gearFor(press, inventoryOf({ ...full, items: full.items.map((i) => i.catalogId === 'discos' ? { ...i, status: 'fuera-servicio' as const } : i) }))).toBeNull()
    const id = full.items[0].id
    expect(gearFor(press, inventoryOf(full, { temp: [{ id, status: 'ocupada', until: 100 }], now: 50 }))).toBeNull()
    expect(gearFor(press, inventoryOf(full, { temp: [{ id, status: 'ocupada', until: 100 }], now: 150 }))).not.toBeNull()
  })
  it('respeta incrementos, mínimo, máximo y unidad del equipo', () => {
    const g = gymFromIds(ENV, 'X', ['chest-press']), ex = MAP.get('press-pecho-maquina')!
    Object.assign(g.items[0], { minKg: 7, stepKg: 6, maxKg: 30 })
    const s = loadSpec(ex, 'kg', inventoryOf(g))
    expect([fitLoad(20, s), fitLoad(5, s), fitLoad(90, s)]).toEqual([19, 7, 30])
    Object.assign(g.items[0], { unit: 'lb', minKg: null, maxKg: null, stepKg: fromUnit(10, 'lb') })
    expect(loadSpec(ex, 'kg', inventoryOf(g)).unit).toBe('lb')
  })
  it('un equipo personalizado con equivalencia sirve para los mismos ejercicios', () => {
    const g = gymFromIds(ENV, 'X', ['leg-press'])
    Object.assign(g.items[0], { catalogId: 'eq-mio', worksAs: 'leg-press' })
    expect(gearFor(MAP.get('prensa')!, inventoryOf(g))).toHaveLength(1)
  })
})

describe('generador e inventario', () => {
  it('nunca usa equipo ausente, en muchos gimnasios parciales', () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let k = 0; k < 400; k++) {
      const i = inv(ALL.filter(() => rnd() < k / 400)), goals = [GOALS[k % GOALS.length]]
      const p = generateProgram({ profile: profile({ goals, trainingDays: [0, 1, 3, 4].slice(0, 1 + (k % 4)), experience: (['principiante', 'intermedio', 'avanzado'] as const)[k % 3] }), exercises: EX, env: ENV, inventory: i, startDate: '2026-01-05', cycle: 1 })
      for (const e of used(p)) expect(gearFor(e, i), e.id).not.toBeNull()
    }
  })
  it('sin equipo usa peso corporal y explica lo que no puede cubrir', () => {
    const p = plan([])
    expect(used(p).every((e) => !needsOf(e).length)).toBe(true)
    expect(p.warnings.join(' ')).toMatch(/no hay equipo adecuado para: .*tirón/)
    expect(plan(ALL).warnings.join(' ')).not.toMatch(/no hay equipo adecuado/)
  })
  it('detecta qué ejercicios dejan de poder hacerse al cambiar de gimnasio', () => {
    const p = plan(ALL)
    expect(planGaps(p, MAP, inv(ALL))).toEqual([])
    expect(planGaps(p, MAP, inv([])).length).toBeGreaterThan(0)
  })
})

describe('equivalencias', () => {
  const m = (a: string, b: string) => matchLevel(MAP.get(a)!, MAP.get(b)!)
  it('distingue el mismo movimiento del mismo músculo', () => {
    expect(m('press-banca', 'press-pecho-maquina')).toBe(3)
    expect(m('press-banca', 'pec-deck')).toBe(1)
    expect(m('elevaciones-laterales', 'pajaros-mancuernas')).toBeLessThan(3)
    expect(m('elevaciones-laterales', 'face-pull')).toBeLessThan(3)
    expect(m('extension-cuadriceps', 'prensa')).toBe(1)
    expect(m('curl-femoral', 'curl-femoral-sentado')).toBe(3)
    expect(m('abduccion-maquina', 'patada-polea')).toBeLessThan(3)
    expect(m('press-banca', 'remo-barra')).toBe(0)
  })
  it('solo ofrece lo que se puede hacer con el inventario', () => {
    const i = inv(['mancuernas', 'banco-plano'])
    const a = alternatives(MAP.get('press-banca')!, EX, profile(), i)
    expect(a.length).toBeGreaterThan(0)
    expect(a.every((e) => gearFor(e, i))).toBe(true)
    expect(matchLevel(MAP.get('press-banca')!, a[0])).toBe(3)
  })
})

describe('evaluación mensual con Arsenal', () => {
  it('cambia los ejercicios sin equipo por equivalentes del gimnasio activo', () => {
    const p = profile(), program = active(p), i = inv(['mancuernas', 'banco-ajustable', 'bandas', 'estacion-dominadas'])
    const ctx = { profile: p, program, sessions: simulate(program, () => ({})), exercises: EX, env: ENV, today: '2026-02-02', inventory: i }, eng = new RuleEngine()
    const next = eng.propose(ctx, eng.analyze(ctx))
    for (const e of used(next)) if (!gearFor(e, i)) expect(next.changes.some((c) => c.exerciseId === e.id && /No hay un ejercicio equivalente/.test(c.reason)), e.id).toBe(true)
    expect(next.changes.some((c) => c.type === 'ejercicio' && c.reason.includes('falta'))).toBe(true)
  })
  it('no pasa del máximo del equipo: sube repeticiones', () => {
    const p = profile(), program = active(p), g = gymFromIds(ENV, 'X', ALL)
    const target = used(program).find((e) => e.loadType === 'maquina' || e.loadType === 'polea')!
    for (const d of program.days) for (const i of d.items) if (i.exerciseId === target.id) i.weightKg = 40
    for (const x of g.items) if (needsOf(target).flat().includes(x.catalogId)) x.maxKg = 40
    const ctx = { profile: p, program, sessions: simulate(program, () => ({ rir: 3 })), exercises: EX, env: ENV, today: '2026-02-02', inventory: inventoryOf(g) }, eng = new RuleEngine()
    const next = eng.propose(ctx, eng.analyze(ctx))
    for (const d of next.days) for (const i of d.items) if (i.exerciseId === target.id) expect(i.weightKg).toBeLessThanOrEqual(40)
    expect(next.changes.some((c) => c.exerciseId === target.id && c.type === 'repeticiones')).toBe(true)
  })
  it('en asistidas, rendir sube la exigencia quitando ayuda y no llegar la añade', () => {
    const p = profile(), base = active(p), i = inv(ALL), eng = new RuleEngine()
    base.days[0].items[0] = { ...base.days[0].items[0], exerciseId: 'dominada-asistida', weightKg: 40, repMin: 8, repMax: 12 }
    const run = (reps: number) => { const ctx = { profile: p, program: base, sessions: simulate(base, () => ({ reps, rir: 2 })), exercises: EX, env: ENV, today: '2026-02-02', inventory: i }; return eng.propose(ctx, eng.analyze(ctx)).days[0].items[0].weightKg }
    expect(run(12)).toBe(35)
    expect(run(5)).toBe(45)
  })
  it('al evaluar para otro gimnasio no hereda los kilos de las máquinas', () => {
    const p = profile(), program = { ...active(p), gymId: 'viejo' }, i = inv(ALL), eng = new RuleEngine()
    const sessions = simulate(program, () => ({ reps: 9 })).map((s) => ({ ...s, gymId: 'viejo' })), ctx = { profile: p, program, sessions, exercises: EX, env: ENV, today: '2026-02-02', inventory: i }
    const next = eng.propose(ctx, eng.analyze(ctx)), machines = next.days.flatMap((d) => d.items).filter((x) => ['maquina', 'polea'].includes(MAP.get(x.exerciseId)!.loadType))
    expect(machines.length).toBeGreaterThan(0)
    for (const x of machines) expect(x.weightKg, x.exerciseId).toBeNull()
  })
  it('si el equipo pasa a libras, la carga estimada cae en un valor que existe', () => {
    const gym = gymFromIds(ENV, 'G', ALL), ex = MAP.get('press-pecho-maquina')!, phase = { week: 1, phase: 'progresion' as const, rir: 2, setDelta: 0, loadFactor: 1, description: '' }
    const g = gym.items.find((x) => x.catalogId === 'chest-press')!; g.unit = 'lb'; g.stepKg = 5 * 0.45359237
    const item = { ...active(profile()).days[0].items[0], exerciseId: ex.id, weightKg: 5 }
    const lb = (weightSource: 'estimado' | 'historial') => resolveItem({ ...item, weightSource }, phase, ex, 'kg', inventoryOf(gym)).weightKg! / 0.45359237
    expect(lb('estimado')).toBeCloseTo(10, 3)
    expect(lb('historial')).toBeCloseTo(11.02, 1)
  })
  it('en máquinas no mezcla gimnasios y en asistidas menos ayuda es mejor marca', () => {
    const mk = (id: string, gymId: string, kg: number, ex: string, date: string) => ({ id, programId: 'p', scheduledId: id, dayId: 'd', dayName: 'D', week: 1, phase: 'progresion' as const, date, gymId, status: 'completada' as const, startedAt: 1, finishedAt: 2, updatedAt: 2, notes: '', entries: [{ id: `${id}e`, exerciseId: ex, target: { sets: 1, repMin: 8, repMax: 10, weightKg: kg, restSec: 60, rir: 2 }, sets: [{ weightKg: kg, reps: 10, done: true }], notes: '', discomfort: 'ninguna' as const }] })
    const s = [mk('1', 'a', 40, 'prensa', '2026-01-01'), mk('2', 'b', 90, 'prensa', '2026-01-02'), mk('3', 'a', 45, 'prensa', '2026-01-03')]
    const rec = findRecords(s, MAP)
    expect(rec.map((r) => [r.weightKg, r.previous])).toEqual([[45, '40']])
    expect(performances('prensa', comparable(s, MAP.get('prensa'), 'a'), MAP.get('prensa'))).toHaveLength(2)
    const h = [mk('1', 'a', 40, 'dominada-asistida', '2026-01-01'), mk('2', 'a', 50, 'dominada-asistida', '2026-01-02'), mk('3', 'a', 30, 'dominada-asistida', '2026-01-03')]
    expect(findRecords(h, MAP).map((r) => r.weightKg)).toEqual([30])
  })
})

describe('gimnasios, sesiones y respaldo', () => {
  beforeEach(async () => {
    await db.open()
    await Promise.all(db.tables.map((t) => t.clear()))
    await A.saveProfile(profile())
    await G.createGym('Principal', ALL)
  })
  const start = async () => { const p = await A.proposeFresh(); await A.approveProgram(p.id, today()); const a = (await db.programs.get(p.id))!; return { a, sid: await A.startSession(a, a.schedule[0]) } }

  it('varios gimnasios: cambiar el activo no pierde los demás y no se borra el último', async () => {
    const [main] = await db.gyms.toArray(), home = await G.createGym('Casa', ['mancuernas'])
    expect((await db.settings.get('settings'))!.activeGymId).toBe(home)
    expect((await db.gyms.get(main.id))!.items).toHaveLength(ALL.length)
    await expect(G.createGym('casa')).rejects.toThrow('Ya tienes')
    await G.activateGym(main.id); await G.deleteGym(main.id)
    expect((await db.settings.get('settings'))!.activeGymId).toBe(home)
    await expect(G.deleteGym(home)).rejects.toThrow('al menos un gimnasio')
  })
  it('editar, duplicar y borrar un equipo no toca el catálogo ni el historial', async () => {
    const { sid } = await start(), before = (await db.sessions.get(sid))!, e = before.entries.find((x) => x.gear)!
    expect(before.gymName).toBe('Principal')
    const g = (await db.gyms.toArray())[0], it = g.items.find((i) => i.id === e.gear![0].itemId)!
    await G.saveItem(g.id, { ...it, name: 'Renombrado', maxKg: 50 }); await G.duplicateItem(g.id, it.id)
    expect((await db.gyms.get(g.id))!.items).toHaveLength(ALL.length + 1)
    await G.removeItemFromGym(g.id, it.id)
    expect((await db.sessions.get(sid))!.entries.find((x) => x.id === e.id)!.gear).toEqual(e.gear)
    expect(GEAR_MAP.get(it.catalogId)!.name).toBe(it.name)
    await expect(G.saveItem(g.id, { ...it, minKg: 50, maxKg: 10 })).rejects.toThrow('mínimo')
  })
  it('sustituir conserva las series hechas y registra el original', async () => {
    const { sid } = await start(), e = (await db.sessions.get(sid))!.entries[0], total = e.target.sets
    await A.patchEntry(sid, e.id, (x) => { x.sets[0] = { weightKg: 40, reps: 10, done: true } })
    const alt = alternatives(MAP.get(e.exerciseId)!, EX, profile(), await A.activeInventory(true))[0]
    const nid = await A.replaceEntry(sid, e.id, alt), s = (await db.sessions.get(sid))!
    expect(s.entries[0]).toMatchObject({ exerciseId: e.exerciseId, cut: true, target: { sets: total } })
    expect(s.entries[0].sets).toHaveLength(1)
    expect(s.entries[1]).toMatchObject({ id: nid, exerciseId: alt.id, replacedId: e.exerciseId })
    expect(s.entries[1].sets).toHaveLength(total - 1)
    for (const x of s.entries) await A.patchEntry(sid, x.id, (y) => { y.sets = y.sets.map((z) => ({ ...z, weightKg: z.weightKg ?? 10, reps: 10, done: true })) })
    expect(sessionStatus((await db.sessions.get(sid))!)).toBe('completada')
  })
  it('sin series, sustituye en el sitio; con dolor, conserva el dato', async () => {
    const { sid } = await start(), [a, b] = (await db.sessions.get(sid))!.entries, i = await A.activeInventory()
    const n = (await db.sessions.get(sid))!.entries.length, alt = (id: string, no: string[]) => alternatives(MAP.get(id)!, EX, profile(), i, no)[0]
    const ids = (await db.sessions.get(sid))!.entries.map((x) => x.exerciseId)
    await A.replaceEntry(sid, a.id, alt(a.exerciseId, ids))
    expect((await db.sessions.get(sid))!.entries).toHaveLength(n)
    await A.patchEntry(sid, b.id, (x) => { x.discomfort = 'dolor' })
    await A.replaceEntry(sid, b.id, alt(b.exerciseId, ids))
    const s = (await db.sessions.get(sid))!
    expect(s.entries).toHaveLength(n + 1)
    expect(s.entries.find((x) => x.id === b.id)!.discomfort).toBe('dolor')
  })
  it('el estado temporal no modifica el inventario ni el generador, y termina con la sesión', async () => {
    const { sid } = await start(), g = (await db.gyms.toArray())[0], id = g.items[0].id
    await G.setTemp([id], 'ocupada')
    expect((await A.activeInventory(true)).items.some((i) => i.id === id)).toBe(false)
    expect((await A.activeInventory()).items.some((i) => i.id === id)).toBe(true)
    expect(await db.gyms.get(g.id)).toEqual(g)
    const e = (await db.sessions.get(sid))!.entries[0]
    await A.patchEntry(sid, e.id, (x) => { x.sets[0] = { weightKg: 40, reps: 10, done: true } })
    await A.finishSession(sid, { notes: '' })
    expect(await db.tempStatus.count()).toBe(0)
  })
  it('en otro gimnasio no arrastra los kilos de las máquinas', async () => {
    const p = await A.proposeFresh(); await A.approveProgram(p.id, today())
    await G.createGym('Otro', ALL)
    const a = (await db.programs.get(p.id))!, sid = await A.startSession(a, a.schedule[0]), s = (await db.sessions.get(sid))!
    expect(s.gymName).toBe('Otro')
    for (const e of s.entries) if (['maquina', 'polea'].includes(MAP.get(e.exerciseId)!.loadType)) expect(e.target.weightKg).toBeNull()
  })
  it('el respaldo incluye gimnasios y catálogo propio, y acepta los de la versión 1', async () => {
    await G.saveCustomGear({ ...GEAR[0], id: 'eq-1', name: 'Mi máquina' }); await G.addToGym((await db.gyms.toArray())[0].id, ['eq-1'])
    const b = await createBackup(), raw = JSON.stringify(b)
    await Promise.all(db.tables.map((t) => t.clear()))
    await restoreBackup(parseBackup(raw))
    expect((await db.gyms.toArray())[0].items.at(-1)!.name).toBe('Mi máquina'); expect(await db.customGear.count()).toBe(1)
    const old = JSON.parse(raw); old.version = 1; delete old.data.gyms; delete old.data.customGear; delete old.data.settings[0]?.activeGymId
    const m = parseBackup(JSON.stringify(old))
    expect(m.data.gyms[0].name).toBe('Gimnasio principal'); expect(m.data.settings[0].activeGymId).toBe(m.data.gyms[0].id)
  })
  it('actualiza una base de datos de la versión 1 sin perder registros', async () => {
    const { a, sid } = await start(), s = (await db.sessions.get(sid))!
    db.close(); await Dexie.delete(db.name)
    const v1 = new Dexie(db.name)
    v1.version(1).stores({ profile: 'id', programs: 'id, status, cycle', sessions: 'id, programId, date, status', reports: 'id, programId', xp: 'id, date, kind', checks: 'id, date', achievements: 'id', notes: 'id, date', goals: 'id', customExercises: 'id', settings: 'id', safety: 'id' })
    const strip = <T extends { gymId?: string; gymName?: string }>({ gymId: _i, gymName: _n, ...r }: T) => r
    await v1.table('profile').add(profile()); await v1.table('programs').add(strip(a)); await v1.table('sessions').add(strip(s)); v1.close()
    const up = new HunterDB(); await up.open()
    const [g] = await up.gyms.toArray()
    expect(g.items.length).toBeGreaterThan(10); expect((await up.settings.get('settings'))!.activeGymId).toBe(g.id)
    expect((await up.sessions.get(sid))!).toMatchObject({ gymId: g.id, entries: s.entries })
    up.close()
  })
  it('sin perfil no inventa un gimnasio', () => {
    expect(withArsenal({ profile: [], gyms: [], settings: [], programs: [], sessions: [] }, ENV).gyms).toEqual([])
  })
})
