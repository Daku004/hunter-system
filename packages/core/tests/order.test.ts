import { expect, it } from 'vitest'
import { RuleEngine } from '@hunter/core/adaptation/ruleEngine'
import { computeRewards } from '@hunter/core/rpg/rewards'
import { overview } from '@hunter/core/stats/stats'
import type { Snapshot } from '@hunter/core/stats/stats'
import { normalize } from '@hunter/core/testing/cases'
import { ENV, EX, active, invOf, profile, simulate } from '@hunter/core/testing/fixtures'

it('el orden en que la base devuelve los datos no cambia informe, propuesta ni recompensas', () => {
  const p = profile({ goals: ['fuerza'], experience: 'intermedio' }), old = { ...active(p, '2025-12-01'), id: 'p-old', status: 'archivado' as const }, program = { ...active(p), cycle: 2 }
  const day = simulate(program, (_e, w, s) => ({ reps: 7 + w, weightKg: 17.3 + w * 1.1 + s, rir: 2 })), before = simulate(old, () => ({ reps: 9, weightKg: 16.7 })).map((s) => ({ ...s, id: `o${s.id}` }))
  // Dos sesiones con la misma hora exacta: el empate también debe resolverse igual.
  const twin = { ...day[3], id: 'gemela' }, sessions = [...before, ...day, twin]
  const run = (mix: <T>(l: T[]) => T[]) => {
    const list = mix(sessions), engine = new RuleEngine(), ctx = { profile: p, program, sessions: list, exercises: EX, env: ENV, today: '2026-02-02', inventory: invOf(p) }
    const report = engine.analyze(ctx), next = engine.propose(ctx, report)
    const snap: Snapshot = { profile: p, exercises: EX, programs: mix([old, program]), sessions: list, reports: [report], xp: [], checks: [], achievements: [], goals: mix([{ id: 'a', title: 'A', type: 'sesiones' as const, target: 3, createdAt: 1 }, { id: 'b', title: 'B', type: 'sesiones' as const, target: 4, createdAt: 1 }]) }
    const r = computeRewards(snap, { today: '2026-02-02', now: ENV.now })
    const o = overview(snap, '2026-02-02')
    return [normalize([p, report, next].map((x) => ({ ...x, id: '' }))), JSON.stringify(r), o.streak]
  }
  const base = run((l) => [...l])
  expect(run((l) => [...l].reverse())).toEqual(base)
  let k = 7; const shuffle = <T,>(l: T[]) => [...l].map((x) => [(k = (k * 1103515245 + 12345) % 2147483648), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
  for (let i = 0; i < 5; i++) expect(run(shuffle)).toEqual(base)
})
