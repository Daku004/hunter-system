/** Matriz de casos del motor. Se ejecuta igual en Node, en el navegador y en QuickJS. */
import type { Profile, Session } from '@hunter/core/domain/schemas'
import { gymFromIds, inventoryOf } from '@hunter/core/arsenal/inventory'
import { alternatives } from '@hunter/core/training/selection'
import { resolveItem } from '@hunter/core/training/load'
import { generateProgram } from '@hunter/core/training/generator'
import { knownWeights } from '@hunter/core/adaptation/performance'
import { RuleEngine } from '@hunter/core/adaptation/ruleEngine'
import { computeRewards } from '@hunter/core/rpg/rewards'
import { overview } from '@hunter/core/stats/stats'
import { GEAR } from '@hunter/core/data/equipment'
import { draw } from '@hunter/core/illustrations/engine'
import { POSES } from '@hunter/core/illustrations/poses'
import { ENV, EX, MAP, profile, simulate, type Perf } from './fixtures'

const PROFILES: Record<string, Partial<Profile>> = {
  base: {}, fuerza: { goals: ['fuerza'], experience: 'avanzado', trainingMonths: 60, trainingDays: [0, 1, 3, 4], sessionMinutes: 75 },
  mujerLb: { sex: 'mujer', unit: 'lb', bodyWeightKg: 62, experience: 'intermedio', trainingDays: [0, 1, 2, 3, 4], priorityMuscles: ['gluteos', 'espalda'] },
  limitada: { limitations: { rodilla: 2, lumbar: 1 }, avoidTags: ['impacto', 'colgarse'], trainingDays: [1, 4], sessionMinutes: 40 },
  resistencia: { goals: ['resistencia'], age: 58, trainingDays: [0, 2, 5], bodyWeightKg: undefined, sex: undefined },
  seis: { goals: ['hipertrofia', 'grupos'], experience: 'intermedio', trainingDays: [0, 1, 2, 3, 4, 5], sessionMinutes: 90, priorityMuscles: ['pecho'] },
}
const GYMS: Record<string, [string[], 'kg' | 'lb']> = {
  completo: [GEAR.map((g) => g.id), 'kg'], libras: [GEAR.map((g) => g.id), 'lb'],
  basico: [['mancuernas', 'banco-ajustable', 'bandas'], 'kg'], maquinas: [GEAR.filter((g) => g.category === 'maquinas' || g.category === 'cardio').map((g) => g.id), 'kg'],
}
const PERFS: Record<string, Perf> = {
  sube: (e) => ({ reps: e.metric === 'segundos' ? 600 : 30, rir: 2 }), estanca: () => ({ reps: 9, rir: 2 }), falla: (_e, w) => ({ reps: w > 1 ? 2 : 6, rir: 0 }),
  progresa: (_e, w, s) => ({ reps: 7 + w, rir: s ? 1 : 3 }),
}
/** Los identificadores aleatorios se numeran por orden de aparición. */
export const normalize = (x: unknown) => {
  const ids = new Map<string, string>()
  return JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (u) => { if (!ids.has(u)) ids.set(u, `#${ids.size}`); return ids.get(u)! })
}
export function runCases(): Record<string, string> {
  const out: Record<string, string> = {}, engine = new RuleEngine()
  for (const [pk, po] of Object.entries(PROFILES)) for (const [gk, [ids, unit]] of Object.entries(GYMS)) {
    const p = profile(po), gym = gymFromIds(ENV, gk, ids, unit), inventory = inventoryOf(gym)
    let program
    try { program = { ...generateProgram({ profile: p, exercises: EX, env: ENV, inventory, startDate: '2026-01-05', cycle: 1 }), status: 'activo' as const } } catch (e) { out[`${pk}/${gk}`] = String(e); continue }
    out[`${pk}/${gk}/plan`] = normalize([gym, program])
    out[`${pk}/${gk}/semanas`] = JSON.stringify(program.phases.map((ph) => program.days.map((d) => d.items.map((i) => resolveItem(i, ph, MAP.get(i.exerciseId), p.unit, inventory)))))
    out[`${pk}/${gk}/sustitutos`] = JSON.stringify(program.days.map((d) => d.items.map((i) => alternatives(MAP.get(i.exerciseId)!, EX, p, inventory).map((e) => e.id))))
    for (const [k, perf] of Object.entries(PERFS)) {
      const sessions: Session[] = simulate(program, perf, { recovery: k === 'falla' ? 2 : 4 }).map((s, n) => ({ ...s, gymId: gym.id, entries: s.entries.map((e, j) => (k === 'falla' && n % 3 === 0 && j === 0 ? { ...e, discomfort: 'dolor' as const } : e)) }))
      const ctx = { profile: p, program, sessions, exercises: EX, env: ENV, today: '2026-02-02', inventory }
      const report = engine.analyze(ctx), next = engine.propose(ctx, report)
      const snap = { profile: p, exercises: EX, programs: [program], sessions, reports: [report], xp: [], checks: [], achievements: [], goals: [] }
      const rewards = computeRewards(snap, { today: '2026-02-02', now: ENV.now })
      out[`${pk}/${gk}/${k}`] = normalize([program.id, gym.id, report, next, rewards, overview({ ...snap, xp: rewards.events, achievements: rewards.achievements }, '2026-02-02'), [...knownWeights(sessions, MAP, gym.id)]])
    }
  }
  // El seno y la raíz pueden variar en el último decimal entre motores: a la millonésima no se ve ni cambia nada.
  out.figuras = JSON.stringify(EX.map((e) => [e.id, draw(POSES[e.id].a, POSES[e.id].gear, e.primary, e.secondary), draw(POSES[e.id].b, POSES[e.id].gear, e.primary, e.secondary)]), (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v))
  return out
}
