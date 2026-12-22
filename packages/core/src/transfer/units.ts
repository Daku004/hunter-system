/**
 * Divide los datos en unidades pequeñas (una máquina, un ejercicio del plan, una serie de datos del perfil)
 * para combinar cambios hechos en dos equipos sin que uno pise al otro.
 */
import type { Backup } from './backup'
import type { Gym, Profile, Program, Session } from '@hunter/core/domain/schemas'
import { cmp } from '@hunter/core/lib/dates'

export type Data = Backup['data']
/** Datos que viajan entre equipos. Los ajustes son de cada equipo. */
export const SHARED = ['profile', 'gyms', 'customGear', 'customExercises', 'programs', 'sessions', 'reports', 'xp', 'checks', 'achievements', 'goals', 'notes'] as const
export type SharedTable = (typeof SHARED)[number]
export type Rec = Record<string, unknown> & { id: string }
export type Units = Map<string, unknown>

/** Texto estable de un dato: mismas claves, mismo orden, sin campos vacíos. */
export function canon(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((y) => canon(y === undefined ? null : y)).join()}]`
  if (x && typeof x === 'object') return `{${Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => cmp(a, b)).map(([k, v]) => `${JSON.stringify(k)}:${canon(v)}`).join()}}`
  return JSON.stringify(x) ?? 'null'
}
/** Huella de 106 bits para detectar cambios. No es una firma de seguridad. */
export function print(x: unknown): string {
  const s = canon(x), run = (seed: number) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
  }
  return `${run(0)}.${run(7919)}`
}

/** Lo que no se comparte: la sesión abierta y las propuestas sin aprobar. */
export const isShared = (t: string, r: unknown) =>
  t === 'sessions' ? (r as Session).status !== 'activa' : t === 'programs' ? ['activo', 'archivado'].includes((r as Program).status) : true

const pick = (o: object, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k, v]) => keys.includes(k) && v !== undefined))
const omit = (o: object, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !keys.includes(k) && v !== undefined))
type Obj = Record<string, unknown>
const obj = (u: Units, k: string) => (u.get(k) ?? {}) as Obj
/** Elementos `prefijo:id`, en el orden guardado; los que no estén en él van al final. */
function listed<T>(u: Units, prefix: string, order: string[], ok: (x: T) => boolean = () => true): [string, T][] {
  const all = new Map([...u].filter(([k, v]) => k.startsWith(prefix) && ok(v as T)).map(([k, v]) => [k.slice(prefix.length), v as T]))
  const ids = [...order.filter((x) => all.has(x)), ...[...all.keys()].filter((x) => !order.includes(x)).sort(cmp)]
  return ids.map((x) => [x, all.get(x)!])
}

export const PROFILE_BLOCKS = {
  personal: ['alias', 'age', 'sex', 'heightCm', 'bodyWeightKg', 'unit'],
  objetivos: ['experience', 'trainingMonths', 'structuredBefore', 'goals', 'priorityMuscles'],
  disponibilidad: ['trainingDays', 'sessionMinutes'],
  limites: ['limitations', 'limitationNotes', 'avoidTags', 'avoidExercises'],
  gustos: ['preferExercises'], origen: ['equipment', 'createdAt'], sello: ['updatedAt'],
}
const FEEL = ['notes', 'recovery']

/** La primera unidad de cada registro indica si existe. */
export function split(t: SharedTable, r: unknown): Units {
  const u: Units = new Map()
  if (t === 'profile') for (const [k, keys] of Object.entries(PROFILE_BLOCKS)) u.set(k, pick(r as Profile, keys))
  else if (t === 'programs') {
    const p = r as Program
    u.set('meta', { ...omit(p, ['id', 'status', 'endedAt', 'days', 'schedule', 'edits', 'updatedAt']), days: p.days.map((d) => d.id), slots: p.schedule.map((s) => s.id) })
    u.set('estado', pick(p, ['status', 'endedAt']))
    for (const d of p.days) {
      u.set(`day:${d.id}`, { name: d.name, focus: d.focus, order: d.items.map((i) => i.id) })
      for (const i of d.items) u.set(`item:${i.id}`, { day: d.id, ...omit(i, ['id']) })
    }
    for (const s of p.schedule) u.set(`slot:${s.id}`, omit(s, ['id']))
    u.set('edits', p.edits); u.set('sello', pick(p, ['updatedAt']))
  } else if (t === 'sessions') {
    const s = r as Session
    u.set('meta', omit(s, ['id', 'status', 'entries', 'excluded', 'updatedAt', ...FEEL]))
    u.set('estado', pick(s, ['status'])); u.set('sensaciones', pick(s, FEEL)); u.set('calculos', { excluded: s.excluded ?? false })
    u.set('orden', s.entries.map((e) => e.id))
    for (const e of s.entries) u.set(`entry:${e.id}`, omit(e, ['id']))
    u.set('sello', pick(s, ['updatedAt']))
  } else if (t === 'gyms') {
    const g = r as Gym
    u.set('meta', pick(g, ['name', 'createdAt'])); u.set('orden', g.items.map((i) => i.id))
    for (const i of g.items) u.set(`gear:${i.id}`, omit(i, ['id']))
    u.set('sello', pick(g, ['updatedAt']))
  } else if (t === 'goals') {
    u.set('meta', omit(r as Rec, ['id', 'achievedAt']))
    if ((r as Obj).achievedAt != null) u.set('logrado', (r as Obj).achievedAt)
  } else u.set('meta', omit(r as Rec, ['id']))
  return u
}
export function join(t: SharedTable, id: string, u: Units): Rec {
  if (t === 'profile') return { id, ...Object.assign({}, ...Object.keys(PROFILE_BLOCKS).map((k) => obj(u, k))) }
  if (t === 'programs') {
    const { days, slots, ...meta } = obj(u, 'meta') as Obj & { days: string[]; slots: string[] }
    return {
      id, ...meta, ...obj(u, 'estado'), ...obj(u, 'sello'), edits: u.get('edits') ?? [],
      days: listed<Obj>(u, 'day:', days).map(([d, { order, ...rest }]) => ({ id: d, ...rest, items: listed<Obj>(u, 'item:', order as string[], (i) => i.day === d).map(([i, { day: _, ...x }]) => ({ id: i, ...x })) })),
      schedule: listed<Obj>(u, 'slot:', slots).map(([s, x]) => ({ id: s, ...x })),
    }
  }
  if (t === 'sessions') {
    const { excluded } = obj(u, 'calculos')
    return { id, ...obj(u, 'meta'), ...obj(u, 'estado'), ...obj(u, 'sensaciones'), ...(excluded ? { excluded: true } : {}), entries: listed<Obj>(u, 'entry:', (u.get('orden') ?? []) as string[]).map(([e, x]) => ({ id: e, ...x })), ...obj(u, 'sello') }
  }
  if (t === 'gyms') return { id, ...obj(u, 'meta'), items: listed<Obj>(u, 'gear:', (u.get('orden') ?? []) as string[]).map(([i, x]) => ({ id: i, ...x })), ...obj(u, 'sello') }
  if (t === 'goals') return { id, ...obj(u, 'meta'), ...(u.has('logrado') ? { achievedAt: u.get('logrado') } : {}) }
  return { id, ...obj(u, 'meta') }
}

// ── Reglas automáticas. Todas dan lo mismo sea cual sea el orden de los dos valores.
type Rule = (a: never, b: never) => unknown
const min = (a: number, b: number) => Math.min(a, b), max = (a: number, b: number) => Math.max(a, b)
const first = (a: unknown, b: unknown) => (print(a) <= print(b) ? a : b)
const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])].sort(cmp)
/** Une dos órdenes: parte de uno y coloca lo que falta detrás del mismo vecino que tenía en el otro. */
export function mergeOrder(a: string[], b: string[]): string[] {
  const p = first(a, b) as string[], q = p === a ? b : a, out = [...p]
  q.forEach((x, i) => { if (!out.includes(x)) out.splice(i ? out.indexOf(q[i - 1]) + 1 : 0, 0, x) })
  return out
}
const newest = (a: { updatedAt: number }, b: { updatedAt: number }) => ({ updatedAt: max(a.updatedAt, b.updatedAt) })
const oldest = (a: Obj, b: Obj) => ({ ...(first(a, b) as Obj), at: min(a.at as number, b.at as number) })
const limits = (a: Profile, b: Profile) => ({
  limitations: Object.fromEntries(union(Object.keys(a.limitations), Object.keys(b.limitations)).map((j) => [j, max((a.limitations as Record<string, number>)[j] ?? 0, (b.limitations as Record<string, number>)[j] ?? 0)])),
  limitationNotes: union([a.limitationNotes, b.limitationNotes].filter((x) => x.trim())).join('\n').slice(0, 4000),
  avoidTags: union(a.avoidTags, b.avoidTags), avoidExercises: union(a.avoidExercises, b.avoidExercises),
})
type Status = { status: string; endedAt?: number }
const status = (a: Status, b: Status) => {
  const ends = [a.endedAt, b.endedAt].filter((x): x is number => x != null)
  return { status: a.status === 'archivado' || b.status === 'archivado' ? 'archivado' : 'activo', ...(ends.length ? { endedAt: Math.min(...ends) } : {}) }
}
/** Si solo difiere el peso, el escrito a mano gana al deducido. Si no, hay que preguntar. */
const item = (a: Obj, b: Obj) => {
  const rest = (x: Obj) => canon(omit(x, ['weightKg', 'weightSource'])), manual = [a, b].filter((x) => x.weightSource === 'manual')
  return rest(a) === rest(b) && manual.length === 1 ? manual[0] : undefined
}
const day = (a: { order: string[] }, b: { order: string[] }) => ({ ...(first(a, b) as object), order: mergeOrder(a.order, b.order) })
const edits = (a: { at: number }[], b: { at: number }[]) => [...new Map([...a, ...b].map((e) => [canon(e), e])).values()].sort((x, y) => x.at - y.at || cmp(canon(x), canon(y)))

/** Regla cuando ambos lados cambiaron la misma unidad. Sin regla, o si devuelve `undefined`, se pregunta. */
export function ruleFor(t: SharedTable, u: string): Rule | undefined {
  const k = u.split(':')[0]
  if (k === 'sello') return newest as Rule
  if (k === 'orden') return mergeOrder as Rule
  const R: Partial<Record<SharedTable, Record<string, Rule>>> = {
    profile: { limites: limits as Rule, gustos: ((a: Profile, b: Profile) => ({ preferExercises: union(a.preferExercises, b.preferExercises) })) as Rule, origen: ((a: Profile, b: Profile) => ({ equipment: union(a.equipment, b.equipment), createdAt: min(a.createdAt, b.createdAt) })) as Rule },
    programs: { meta: first as Rule, estado: status as Rule, day: day as Rule, item: item as Rule, edits: edits as Rule },
    sessions: { meta: first as Rule, estado: first as Rule, calculos: (() => ({ excluded: true })) as Rule },
    goals: { logrado: min as Rule },
    xp: { meta: ((a: Obj, b: Obj) => ({ ...(first(a, b) as Obj), amount: max(a.amount as number, b.amount as number), at: min(a.at as number, b.at as number) })) as Rule },
    checks: { meta: oldest as Rule }, achievements: { meta: oldest as Rule },
    reports: { meta: ((a: Obj, b: Obj) => (a.createdAt === b.createdAt ? first(a, b) : (a.createdAt as number) < (b.createdAt as number) ? a : b)) as Rule },
  }
  return R[t]?.[k]
}
