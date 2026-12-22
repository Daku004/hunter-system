import { describe, expect, it } from 'vitest'
import { applyChanges, midCycleSuggestion, RuleEngine } from '@hunter/core/adaptation/ruleEngine'
import { findRecords, performances } from '@hunter/core/adaptation/performance'
import { conflicts } from '@hunter/core/training/selection'
import { programSchema, reportSchema, type Profile, type Program, type Report, type Session } from '@hunter/core/domain/schemas'
import { ENV, EX, MAP, active, invOf, profile, simulate } from '@hunter/core/testing/fixtures'

const engine = new RuleEngine()
const today = '2026-02-02'
function run(p: Profile, program: Program, sessions: Session[], previousReport?: Report) {
  const ctx = { profile: p, program, sessions, exercises: EX, env: ENV, today, previousReport, inventory: invOf(p) }
  const report = engine.analyze(ctx)
  const next = engine.propose(ctx, report)
  expect(() => reportSchema.parse(report)).not.toThrow()
  expect(() => programSchema.parse(next)).not.toThrow()
  return { report, next }
}
const loadOf = (n: Program, id: string) => n.days.flatMap((d) => d.items).find((i) => i.exerciseId === id)

const ups = (n: Program) => n.changes.filter((c) => c.type === 'carga' && c.patch!.weightKg! > n.baseDays!.flatMap((d) => d.items).find((i) => i.id === c.itemId)!.weightKg!).length

describe('adaptación mensual', () => {
  // Sin máquinas ni mancuernas grandes: con barra y polea el salto de 2,5 kg es menor del 10 %
  const p = profile({ experience: 'intermedio', structuredBefore: true }), base = active(p), program = { ...base, phases: active(profile()).phases }
  const target = program.days.flatMap((d) => d.items).find((i) => ['barra', 'polea'].includes(MAP.get(i.exerciseId)!.loadType))!.exerciseId

  it('sube la carga de forma conservadora con el ejemplo 12-10-9 → 12-12-12', () => {
    const table = [[12, 10, 9], [12, 12, 10], [12, 12, 12], [12, 12, 12]]
    const { report, next } = run(p, program, simulate(program, (ex, w, s) => (ex.id === target ? { weightKg: 40, reps: table[w - 1][s] ?? 12 } : { reps: 9 })))
    expect(report.analyses.find((a) => a.exerciseId === target)!.verdict).toBe('listo-para-subir')
    const w = loadOf(next, target)!.weightKg!
    expect(w).toBeGreaterThan(40); expect(w).toBeLessThanOrEqual(45)
    const c = next.changes.find((x) => x.exerciseId === target && x.type === 'carga')!
    expect(c.reason).toContain('12, 12, 12')
    // Rechazar el cambio conserva la carga real
    const kept = applyChanges(next.baseDays!, next.basePhases!, next.changes.map((x) => ({ ...x, accepted: false })), EX)
    expect(kept.days.flatMap((d) => d.items).find((i) => i.exerciseId === target)!.weightKg).toBe(40)
  })
  it('no sube con una sola sesión buena ni con RIR 0', () => {
    const one = run(p, program, simulate(program, (_, w) => ({ weightKg: 40, reps: w === 4 ? 15 : 9 })))
    expect(ups(one.next)).toBe(0)
    const hard = run(p, program, simulate(program, () => ({ weightKg: 40, rir: 0 })))
    expect(ups(hard.next)).toBe(0)
  })
  it('baja la carga si no se alcanza el rango', () => {
    const { report, next } = run(p, program, simulate(program, (ex) => (ex.id === target ? { weightKg: 40, reps: 5 } : { reps: 9 })))
    expect(report.analyses.find((a) => a.exerciseId === target)!.verdict).toBe('dificultad')
    expect(loadOf(next, target)!.weightKg!).toBeLessThan(40)
  })
  it('sustituye ejercicios con dolor por opciones permitidas', () => {
    const s = simulate(program, () => ({ reps: 9 }))
    s[0].entries.find((e) => e.exerciseId === target)!.discomfort = 'dolor'
    const { next } = run(p, program, s)
    const c = next.changes.find((x) => x.exerciseId === target)!
    expect(['ejercicio', 'series']).toContain(c.type)
    if (c.type === 'ejercicio') { expect(loadOf(next, target)).toBeUndefined(); expect(conflicts(MAP.get(c.patch!.exerciseId!)!, p, invOf(p))).toEqual([]) }
  })
  it('con fatiga propone descarga y bloquea subidas', () => {
    const { report, next } = run(p, program, simulate(program, () => ({ weightKg: 40 }), { recovery: 2 }))
    expect(report.fatigue).toBe(true)
    expect(next.phases[0].phase).toBe('recuperacion')
    expect(next.changes.some((c) => c.type === 'carga')).toBe(false)
  })
  it('detecta estancamiento: primero volumen, en el segundo ciclo cambia el ejercicio', () => {
    const sessions = simulate(program, (ex) => ({ weightKg: 40, reps: ex.metric === 'segundos' ? 40 : 10 }))
    const a = run(p, program, sessions)
    const c = a.next.changes.filter((x) => x.patch)
    expect(c.length).toBeGreaterThan(0); expect(c.filter((x) => x.type === 'series').length).toBeLessThanOrEqual(2)
    const b = run(p, program, sessions, a.report)
    expect(b.next.changes.some((x) => x.type === 'ejercicio')).toBe(true)
  })
  it('sin registros no cambia nada y lo dice', () => {
    const { report, next } = run(p, program, [])
    expect(report.compliance).toBe(0)
    expect(next.changes.every((c) => !c.patch && !c.phasePatch)).toBe(true)
    expect(report.recommendations[0]).toContain('No hay sesiones')
  })
  it('modifica como mucho una variable por ejercicio', () => {
    const { next } = run(p, program, simulate(program, () => ({ weightKg: 40 })))
    const ids = next.changes.filter((c) => c.itemId).map((c) => c.itemId)
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of next.changes.filter((x) => x.type === 'carga')) expect(Object.keys(c.patch!).sort()).toEqual(['weightKg', 'weightSource'])
  })
  it('las pausas por salud no bajan el cumplimiento', () => {
    const prog = { ...program, schedule: program.schedule.map((s) => (s.week === 4 ? { ...s, skipped: 'salud' as const } : s)) }
    expect(run(p, prog, simulate(program, () => ({}), { weeks: 3 })).report.compliance).toBe(1)
  })
  it('reorganiza el plan si cambian los días y conserva cargas', () => {
    const q = profile({ trainingDays: [0, 1, 3, 4] })
    const { next } = run(q, program, simulate(program, () => ({ weightKg: 40, reps: 9 })))
    expect(next.days).toHaveLength(4); expect(next.changes[0].type).toBe('estructura')
    expect(next.days.flatMap((d) => d.items).some((i) => i.weightSource === 'historial' && i.weightKg === 40)).toBe(true)
  })
  it('ignora la semana de recuperación al comparar', () => {
    const q = profile({ experience: 'intermedio' }), prog = active(q)
    expect(prog.phases[3].phase).toBe('recuperacion')
    const { report } = run(q, prog, simulate(prog, (_, w) => ({ weightKg: w === 4 ? 30 : 40 })))
    expect(report.analyses.every((a) => a.lastWeightKg === 40)).toBe(true)
  })
  it('récords: la primera sesión es referencia; sugerencia intraciclo tras dos éxitos', () => {
    const s = simulate(program, (_, w) => ({ weightKg: 40 + (w > 2 ? 2.5 : 0) }), { weeks: 3 })
    const rec = findRecords(s, MAP).filter((r) => r.exerciseId === target)
    expect(rec).toHaveLength(1); expect(rec[0].weightKg).toBe(42.5)
    const item = { ...program.days.flatMap((d) => d.items).find((i) => i.exerciseId === target)!, weightKg: 40 }
    expect(midCycleSuggestion(item, MAP.get(target), performances(target, s.slice(0, 3)), 'kg', invOf(profile()))).toBeNull()
    expect(midCycleSuggestion(item, MAP.get(target), performances(target, s.filter((x) => x.week <= 2)), 'kg', invOf(profile()))!.weightKg).toBeGreaterThan(40)
  })
})
