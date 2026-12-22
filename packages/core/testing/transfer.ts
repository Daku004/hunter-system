/** Ida y vuelta de un archivo entre dos equipos, para comparar motores JavaScript y medir tiempos. */
import type { Data } from '../src/transfer/units'
import { clone, type Env } from '../src/env'
import { DEFAULT_SETTINGS } from '../src/domain/defaults'
import { gymFromTags } from '../src/arsenal/inventory'
import { merge } from '../src/transfer/merge'
import { readPackage, writePackage } from '../src/transfer/package'
import { newState } from '../src/transfer/sync'
import { active, profile, simulate } from './fixtures'

export function runTransfer(cycles = 1): string {
  let n = 0
  const env: Env = { now: Date.UTC(2026, 2, 1), today: '2026-03-01', id: (p) => `${p}test-${n++}` }, p = profile(), gym = { ...gymFromTags(env, ['mancuernas', 'maquinas', 'banco']), id: 'gym-1' }
  const fix = <T,>(x: T): T => { const ids = new Map<string, string>(); return JSON.parse(JSON.stringify(x).replace(/00000000-0000-4000-8000-\d{12}/g, (m) => { if (!ids.has(m)) ids.set(m, `u${ids.size}`); return ids.get(m)! })) as T }
  const plans = Array.from({ length: cycles }, (_, i) => { const plan = { ...active(p), id: `p${i}`, status: i ? ('archivado' as const) : ('activo' as const) }; return { plan, sessions: simulate(plan, () => ({ reps: 9 })).map((s) => ({ ...s, id: `${s.id}-${i}` })) } })
  const data: Data = fix({ profile: [p], programs: plans.map((x) => x.plan), sessions: plans.flatMap((x) => x.sessions), reports: [], xp: [], checks: [], achievements: [], notes: [{ id: 'n', date: '2026-02-01', text: 'Sensación 💪 buena', at: 1 }], goals: [], customExercises: [], settings: [DEFAULT_SETTINGS], gyms: [gym], customGear: [] })
  const device = { name: 'PC', platform: 'test', appVersion: '1' }, none: Data = { ...data, profile: [], programs: [], sessions: [], notes: [], gyms: [], settings: [] }
  const out = writePackage({ data, state: newState(env, 'pc'), kind: 'transferencia', device, env })
  const got = merge({ data: none, state: newState(env, 'movil') }, readPackage(out.files), {}, env)
  const there = clone(got.data), here = clone(data)
  there.programs[0].days[0].items[0].weightKg = 33; there.notes[0].text = 'allí'; here.programs[0].days[0].items[0].weightKg = 44; here.notes[0].text = 'aquí'; there.sessions[0].entries[0].sets[0].reps = 3
  const back = writePackage({ data: there, state: got.state, kind: 'incremental', device, env, peerKnows: out.state.knows })
  const end = merge({ data: here, state: out.state }, readPackage(back.files), {}, env)
  return JSON.stringify([Object.entries(out.files).map(([k, v]) => [k, v.length]), got.lines, back.records, end.lines, end.questions, end.notices, end.data, end.state])
}
