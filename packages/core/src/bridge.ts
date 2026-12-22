/**
 * Puerta única para plataformas que no son JavaScript. Entra y sale texto JSON.
 * Cada operación recibe datos y devuelve lo que hay que guardar: nunca guarda nada.
 */
import * as S from './domain/schemas'
import { DEFAULT_SETTINGS } from './domain/defaults'
import { BASE_EXERCISES } from './data/exercises'
import { inventoryOf } from './arsenal/inventory'
import type { Env } from './env'
import { draw } from './illustrations/engine'
import { POSES } from './illustrations/poses'
import { computeRewards } from './rpg/rewards'
import * as Gyms from './rules/gyms'
import * as Journal from './rules/journal'
import * as Plan from './rules/plan'
import * as Session from './rules/session'
import type { World } from './rules/world'
import type { Snapshot } from './stats/stats'
import { BACKUP_VERSION, type Backup } from './transfer/backup'
import { CATALOG_VERSION, FORMAT_VERSION, RULES_VERSION } from './transfer/package'

type Data = Backup['data']
const exercisesOf = (d: Data) => [...BASE_EXERCISES, ...d.customExercises]
const snap = (d: Data): Snapshot => ({ profile: d.profile[0], exercises: exercisesOf(d), programs: d.programs, sessions: d.sessions, reports: d.reports, xp: d.xp, checks: d.checks, achievements: d.achievements, goals: d.goals })
const inventory = (d: Data) => inventoryOf(d.gyms.find((g) => g.id === d.settings[0]?.activeGymId))
const world = (d: Data, env: Env): World => {
  if (!d.profile[0]) throw new Error('Primero configura tu perfil.')
  return { profile: d.profile[0], exercises: exercisesOf(d), sessions: d.sessions, inventory: inventory(d), available: inventory(d), env }
}
const programOf = (d: Data, id: string) => { const p = d.programs.find((x) => x.id === id); if (!p) throw new Error('Ese plan ya no existe.'); return p }

export const operations = {
  info: () => ({ schema: BACKUP_VERSION, rules: RULES_VERSION, catalog: CATALOG_VERSION, format: FORMAT_VERSION, exercises: BASE_EXERCISES.length }),
  /** Alta: perfil, primer gimnasio y propuesta de plan. */
  setup: (i: { profile: Omit<S.Profile, 'id' | 'createdAt' | 'updatedAt'>; gymName: string; gear: string[] }, env: Env) => {
    const profile = Journal.makeProfile(i.profile, undefined, env), gym = Gyms.firstGym(i.gymName, i.gear, profile.unit, env)
    const settings: S.Settings = { ...DEFAULT_SETTINGS, activeGymId: gym.id }
    const proposal = Plan.freshProposal({ profile, exercises: BASE_EXERCISES, programs: [], sessions: [], reports: [], xp: [], checks: [], achievements: [], goals: [] }, inventoryOf(gym), env)
    return { profile, gym, settings, proposal }
  },
  approve: (i: { data: Data; programId: string; startDate: string }, env: Env) => ({ programs: Plan.approve(i.data.programs.find((p) => p.id === i.programId), i.data.programs, i.data.sessions, i.data.profile[0], i.startDate, env) }),
  begin: (i: { data: Data; programId: string; slotId: string }, env: Env) => {
    const p = programOf(i.data, i.programId), slot = p.schedule.find((s) => s.id === i.slotId)
    if (!slot) throw new Error('Ese día ya no está en el plan.')
    return { session: Session.existingSession(i.data.sessions, p, slot) ?? Session.begin(p, slot, world(i.data, env)) }
  },
  finish: (i: { data: Data; sessionId: string; notes: string; recovery?: number }, env: Env) => {
    const s = i.data.sessions.find((x) => x.id === i.sessionId)
    if (!s) throw new Error('Esa sesión ya no existe.')
    return Session.finish(s, i.data.programs.find((p) => p.id === s.programId), { notes: i.notes, recovery: i.recovery }, exercisesOf(i.data), env)
  },
  rewards: (i: { data: Data }, env: Env) => computeRewards(snap(i.data), env),
  evaluate: (i: { data: Data; programId: string }, env: Env) => Plan.evaluate(snap(i.data), i.programId, inventory(i.data), env),
  figure: (i: { exerciseId: string }) => {
    const ex = BASE_EXERCISES.find((e) => e.id === i.exerciseId), pose = POSES[i.exerciseId]
    return ex && pose ? { start: draw(pose.a, pose.gear, ex.primary, ex.secondary), end: draw(pose.b, pose.gear, ex.primary, ex.secondary) } : null
  },
}
export type Operation = keyof typeof operations

/** `uuid` lo aporta la plataforma. Los errores previstos vuelven como texto para el usuario. */
export function call(name: string, input: string, when: { now: number; today: string }, uuid: () => string): string {
  try {
    if (!Object.hasOwn(operations, name)) throw new Error(`Operación desconocida: ${name}`)
    const run = operations[name as Operation] as (i: unknown, env: Env) => unknown
    return JSON.stringify({ ok: run(JSON.parse(input), { ...when, id: (p) => p + uuid() }) ?? null })
  } catch (e) {
    return JSON.stringify({ error: e instanceof Error ? e.message : 'Error desconocido.' })
  }
}
