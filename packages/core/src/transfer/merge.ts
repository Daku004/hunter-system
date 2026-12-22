/**
 * Combina los datos de este equipo con los de un archivo. No guarda nada: devuelve el resultado,
 * lo que ha cambiado y las preguntas que solo puede responder el usuario.
 */
import type { Entry as SetEntry, Exercise, Gym, PlanItem, Program, Session } from '@hunter/core/domain/schemas'
import * as S from '@hunter/core/domain/schemas'
import { clone, type Env } from '@hunter/core/env'
import { BASE_EXERCISES } from '@hunter/core/data/exercises'
import { defaultEngine } from '@hunter/core/adaptation/ruleEngine'
import { finished } from '@hunter/core/adaptation/performance'
import { inventoryOf } from '@hunter/core/arsenal/inventory'
import { fmtDay, fmtShort } from '@hunter/core/lib/dates'
import { sessionStatus } from '@hunter/core/rules/session'
import { focusOf } from '@hunter/core/training/generator'
import { personalConflicts } from '@hunter/core/training/selection'
import * as D from './describe'
import type { Package } from './package'
import { alive, covers, entryIn, joined, marksOf, refresh, rootOf, unitsOf, type Cell, type Entry, type SyncState } from './sync'
import { canon, isShared, join, print, ruleFor, SHARED, type Data, type Rec, type SharedTable } from './units'

export interface Question { id: string; title: string; detail?: string; options: { value: string; label: string; text: string }[] }
/** Valor descartado al resolver un conflicto. Queda guardado para poder consultarlo. */
export interface Discarded { title: string; kept: string; discarded: string }
export interface MergeResult {
  questions: Question[]
  /** Cambios que recibirá este equipo, por tipo de dato. */
  lines: string[]
  notices: string[]
  discarded: Discarded[]
  /** Falta un archivo anterior: lo recibido vale, pero puede haber más cambios. */
  gap: boolean
  data: Data; state: SyncState
}

/** Historial: una importación nunca lo borra, diga lo que diga el archivo. */
const KEPT: SharedTable[] = ['profile', 'programs', 'sessions', 'reports', 'xp', 'checks', 'achievements']
const NAMES: [SharedTable, string, string, string, string][] = [
  ['sessions', 'entrenamiento nuevo', 'entrenamientos nuevos', 'entrenamiento corregido', 'entrenamientos corregidos'],
  ['programs', 'plan nuevo', 'planes nuevos', 'plan modificado', 'planes modificados'],
  ['reports', 'informe nuevo', 'informes nuevos', 'informe actualizado', 'informes actualizados'],
  ['gyms', 'gimnasio nuevo', 'gimnasios nuevos', 'gimnasio modificado', 'gimnasios modificados'],
  ['customExercises', 'ejercicio propio nuevo', 'ejercicios propios nuevos', 'ejercicio propio modificado', 'ejercicios propios modificados'],
  ['customGear', 'equipo propio nuevo', 'equipos propios nuevos', 'equipo propio modificado', 'equipos propios modificados'],
  ['goals', 'objetivo nuevo', 'objetivos nuevos', 'objetivo modificado', 'objetivos modificados'],
  ['notes', 'nota nueva', 'notas nuevas', 'nota modificada', 'notas modificadas'],
  ['achievements', 'logro nuevo', 'logros nuevos', 'logro ajustado', 'logros ajustados'],
  ['checks', 'misión confirmada', 'misiones confirmadas', 'misión ajustada', 'misiones ajustadas'],
  ['xp', 'recompensa de experiencia', 'recompensas de experiencia', 'recompensa ajustada', 'recompensas ajustadas'],
]
const GONE: Partial<Record<SharedTable, [string, string]>> = { gyms: ['gimnasio eliminado', 'gimnasios eliminados'], customExercises: ['ejercicio propio eliminado', 'ejercicios propios eliminados'], customGear: ['equipo propio eliminado', 'equipos propios eliminados'], goals: ['objetivo eliminado', 'objetivos eliminados'], notes: ['nota eliminada', 'notas eliminadas'] }
const BLOCK: Record<string, string> = { personal: 'Tus datos personales', objetivos: 'Tu experiencia y objetivos', disponibilidad: 'Tus días de entrenamiento' }
type Obj = Record<string, unknown>

export function merge(local: { data: Data; state: SyncState }, file: Package, answers: Record<string, string>, env: Env): MergeResult {
  if (local.data.sessions.some((s) => s.status === 'activa')) throw new Error('Termina o descarta la sesión en curso antes de combinar datos.')
  const start = refresh(local.data, local.state), { book } = start, me = start.state.me
  // Si el archivo conoce cambios de este equipo que aquí ya no constan, no se reutilizan esos números.
  const counter = Math.max(start.state.counter, file.knows[me] ?? 0) + 1
  const both = [...local.data.customExercises, ...file.data.customExercises], names: D.Names = { ex: new Map([...BASE_EXERCISES, ...both].map((e) => [e.id, e])), unit: local.data.profile[0]?.unit ?? file.data.profile[0]?.unit ?? 'kg' }
  const notices: string[] = [], asks = new Map<string, Question>(), discarded: Discarded[] = [], blended = new Set<string>(), ruled = new Set<string>()
  const fromFile = new Set<string>(), localLabel = 'Este equipo', fileLabel = 'El archivo'

  /** Pregunta por una unidad que cambió en ambos lados. Mientras no haya respuesta se enseña la de aquí. */
  const ask = (e: Entry, u: string, a: Cell, b: Cell, v: Cell['v']): Cell => {
    const q = question(e, u, a.val as Obj, b.val as Obj), had = asks.get(q.id)
    if (had) had.options.forEach((o, i) => { o.text += `\n${q.texts[i]}` })
    else asks.set(q.id, { id: q.id, title: q.title, ...(q.detail ? { detail: q.detail } : {}), options: [{ value: 'local', label: localLabel, text: q.texts[0] }, { value: 'file', label: fileLabel, text: q.texts[1] }] })
    const file_ = answers[q.id] === 'file', win = file_ ? b : a
    if (answers[q.id] === 'file' || answers[q.id] === 'local') discarded.push({ title: q.title, kept: q.texts[file_ ? 1 : 0], discarded: q.texts[file_ ? 0 : 1] })
    return { ...win, v: { ...v, [me]: counter } }
  }
  const question = (e: Entry, u: string, a: Obj, b: Obj): { id: string; title: string; detail?: string; texts: [string, string] } => {
    const [kind] = u.split(':'), id = `${e.t}/${e.id}/${kind === 'slot' ? kind : u}`, meta = (e.cells.get(rootOf(e.t))?.val ?? {}) as Obj
    if (e.t === 'programs' && kind === 'slot') return { id, title: `Fechas de «${meta.name}»`, detail: 'Cambiaste el calendario en los dos equipos.', texts: [D.slot(a as never), D.slot(b as never)] }
    if (e.t === 'programs') return { id, title: names.ex.get(a.exerciseId as string)?.name ?? 'Ejercicio propio', detail: `Plan «${meta.name}»`, texts: [D.planItem(a as unknown as PlanItem, names), D.planItem(b as unknown as PlanItem, names)] }
    if (e.t === 'sessions') {
      const when = `${meta.dayName}, ${fmtDay(meta.date as string).toLowerCase()}`
      return kind === 'entry' ? { id, title: names.ex.get(a.exerciseId as string)?.name ?? 'Ejercicio propio', detail: when, texts: [D.entry(a as unknown as SetEntry, names), D.entry(b as unknown as SetEntry, names)] } : { id, title: 'Notas y recuperación', detail: when, texts: D.fields(a, b, names) }
    }
    const texts = D.fields(a, b, names)
    if (e.t === 'profile') return { id, title: BLOCK[u] ?? 'Tu perfil', texts }
    if (e.t === 'gyms' && kind === 'gear') return { id, title: `${a.name}`, detail: `Equipo de «${meta.name}»`, texts }
    return { id, title: `${a.name ?? a.title ?? 'Dato modificado'}`, detail: { gyms: 'Gimnasio', customExercises: 'Ejercicio propio', customGear: 'Equipo propio', goals: 'Objetivo' }[e.t as string], texts }
  }

  // ── 1. Unidad a unidad
  for (const [k, inc] of file.book) {
    const loc = book.get(k), kept = KEPT.includes(inc.t)
    if (!loc) { if (alive(inc) || !kept) { book.set(k, inc); if (alive(inc)) fromFile.add(k) } continue }
    const la = alive(loc), ia = alive(inc)
    if (la !== ia) {
      // Borrado en un lado: solo gana si quien borró ya conocía todos los cambios del otro.
      const [live, dead] = la ? [loc, inc] : [inc, loc]
      const edited = kept || [...live.cells].some(([u, c]) => !c.x && !covers(dead.cells.get(u)?.v ?? {}, c.v))
      const win = edited ? live : dead, other = edited ? dead : live
      const cells = new Map([...win.cells].map(([u, c]) => [u, { ...c, v: joined(c.v, other.cells.get(u)?.v ?? {}) }]))
      if (!edited) for (const [u, c] of live.cells) if (!cells.has(u)) cells.set(u, { v: c.v, x: true })
      book.set(k, { ...win, cells })
      if (edited && !kept) notices.push(`«${title(live)}» se borró en un equipo y se modificó en el otro: se conserva.`)
      if (edited && !la) fromFile.add(k)
      continue
    }
    const cells = new Map(loc.cells)
    for (const [u, b] of inc.cells) {
      const a = cells.get(u)
      if (!a) { cells.set(u, b); if (!b.x) blended.add(k); continue }
      if (covers(a.v, b.v)) continue
      const v = joined(a.v, b.v)
      if (covers(b.v, a.v) && !(inc.t === 'sessions' && b.x && !a.x)) { cells.set(u, b); blended.add(k); continue }
      if (a.x || b.x) {
        const live = a.x ? b : a
        cells.set(u, { ...live, v })
        if (!live.x) { if (a.x) blended.add(k); if (inc.t !== 'sessions') notices.push(`«${unitName(live)}» se quitó en un equipo y se modificó en el otro: se conserva.`) }
        continue
      }
      if (a.h === b.h) { cells.set(u, { ...a, v }); continue }
      if (inc.t === 'notes') { // Dos textos distintos: se quedan los dos.
        const [x, y] = a.h! <= b.h! ? [a, b] : [b, a]
        cells.set(u, { ...x, v }); blended.add(k)
        entryIn(book, 'notes', `${inc.id.slice(0, 90)}~${y.h!.slice(0, 12)}`).cells.set(u, { ...y, v })
        notices.push('Una nota cambió en los dos equipos: se conservan las dos versiones.')
        continue
      }
      const rule = ruleFor(inc.t, u) as ((x: unknown, y: unknown) => unknown) | undefined, val = rule?.(a.val, b.val)
      if (val === undefined) { const c = ask(loc, u, a, b, v); cells.set(u, c); if (c.val !== a.val) blended.add(k); continue }
      cells.set(u, { v, val, h: print(val) }); blended.add(k); ruled.add(k)
      if (inc.t === 'profile' && u === 'limites') notices.push('Tus limitaciones cambiaron en los dos equipos. Se han unido las más restrictivas: revísalas en tu perfil.')
    }
    fixOrder(inc.t, cells)
    book.set(k, { ...loc, cells })
  }

  // ── 2. Registros completos
  const recs = new Map<SharedTable, Map<string, Rec>>(SHARED.map((t) => [t, new Map()]))
  for (const e of book.values()) if (alive(e)) recs.get(e.t)!.set(e.id, clone(join(e.t, e.id, unitsOf(e))))
  const all = <T,>(t: SharedTable) => [...recs.get(t)!.values()] as unknown as T[]
  const touched = (t: SharedTable, id: string) => blended.has(`${t}|${id}`) || fromFile.has(`${t}|${id}`)

  const programs = all<Program>('programs'), sessions = all<Session>('sessions')
  for (const s of sessions) if (blended.has(`sessions|${s.id}`)) s.status = sessionStatus(s)

  // Ejercicios y equipo propios que alguien borró pero el historial o un plan siguen usando.
  const used = new Set([...programs.flatMap((p) => p.days.flatMap((d) => d.items.map((i) => i.exerciseId))), ...sessions.flatMap((s) => s.entries.flatMap((e) => [e.exerciseId, ...(e.replacedId ? [e.replacedId] : [])]))])
  for (const ex of both) if (used.has(ex.id) && !recs.get('customExercises')!.has(ex.id)) { recs.get('customExercises')!.set(ex.id, ex as unknown as Rec); notices.push(`«${ex.name}» se conserva porque tiene registros.`) }
  const needed = new Set(all<Exercise>('customExercises').flatMap((e) => (e.needs ?? []).flat()))
  for (const g of [...local.data.customGear, ...file.data.customGear]) if (needed.has(g.id) && !recs.get('customGear')!.has(g.id)) recs.get('customGear')!.set(g.id, g as unknown as Rec)

  const exercises = [...BASE_EXERCISES, ...all<Exercise>('customExercises')], map = new Map(exercises.map((e) => [e.id, e])), profile = all<S.Profile>('profile')[0]
  for (const p of programs) if (blended.has(`programs|${p.id}`)) p.days = p.days.map((d) => ({ ...d, focus: focusOf(d.items, map) }))

  // Solo puede haber un plan activo.
  const actives = (l: Program[]) => l.filter((p) => p.status === 'activo').map((p) => p.id)
  const mine = actives(local.data.programs), theirs = actives(file.data.programs), now = programs.filter((p) => p.status === 'activo')
  const rivals = now.length > 1 ? now : !now.length && mine.length && theirs.length ? programs.filter((p) => mine.includes(p.id) || theirs.includes(p.id)) : []
  if (rivals.length > 1) {
    rivals.sort((a, b) => a.createdAt - b.createdAt)
    asks.set('activo', { id: 'activo', title: '¿Con qué plan sigues?', detail: 'El otro se archiva con todo su historial.', options: rivals.map((p) => ({ value: p.id, label: p.name, text: `Desde el ${fmtShort(p.startDate)}\n${p.days.length} días por semana\n${sessions.filter((s) => s.programId === p.id).length} entrenamientos registrados` })) })
    const pick = rivals.some((p) => p.id === answers.activo) ? answers.activo : mine[0] ?? rivals[0].id
    for (const p of rivals) {
      if (p.id === pick) { p.status = 'activo'; delete p.endedAt } else if (p.status === 'activo') { p.status = 'archivado'; p.endedAt = env.now }
    }
  }

  // Dos sesiones del mismo día del plan.
  const slots = new Map<string, Session[]>()
  for (const s of sessions) if (s.scheduledId && finished(s)) slots.set(`${s.programId}|${s.scheduledId}`, [...(slots.get(`${s.programId}|${s.scheduledId}`) ?? []), s])
  for (const l of slots.values()) if (l.length > 1 && l.some((s) => touched('sessions', s.id))) notices.push(`Hay ${l.length} entrenamientos para «${l[0].dayName}» de la semana ${l[0].week}. Se conservan todos. Si uno es un duplicado, ábrelo en Historial y exclúyelo de los cálculos.`)

  check()

  // Un informe hecho sin conocer todas las sesiones se recalcula con las que hay ahora.
  const gyms = all<Gym>('gyms'), reports = all<S.Report>('reports')
  const redone = profile ? reports.map((r) => {
    const p = programs.find((x) => x.id === r.programId), own = sessions.filter((s) => s.programId === r.programId), came = touched('reports', r.id), mixed = ruled.has(`reports|${r.id}`)
    const unseen = (s: Session) => [...book.get(`sessions|${s.id}`)!.cells.values()].some((c) => !covers(file.knows, c.v))
    const stale = own.some((s) => (came && unseen(s)) || ((!came || mixed) && touched('sessions', s.id)))
    if (!p || !stale) return r
    const next = defaultEngine.analyze({ profile, program: p, sessions, exercises, env: { ...env, now: r.createdAt }, today: r.to, inventory: inventoryOf(gyms.find((g) => g.id === p.gymId)), previousReport: reports.find((x) => x.programId === p.previousId) })
    if (canon(next) === canon(r)) return r
    notices.push(`El informe de «${r.programName}» se ha recalculado con los entrenamientos reunidos. Tu plan actual no cambia.`)
    return next
  }) : reports

  // ── 3. Resultado y marcas
  const data: Data = { ...local.data }
  const result: Record<SharedTable, unknown[]> = { ...(Object.fromEntries(SHARED.map((t) => [t, all(t)])) as Record<SharedTable, unknown[]>), reports: redone }
  const lines = summary(local.data, result), moved = (t: SharedTable) => changes(local.data[t], result[t], t).some((n) => n > 0)
  const stale = (['programs', 'sessions', 'profile', 'gyms', 'customExercises'] as const).some(moved)
  const extra = local.data.programs.filter((p) => !isShared('programs', p) && !(stale && p.status === 'propuesto'))
  if (extra.length < local.data.programs.filter((p) => !isShared('programs', p)).length) notices.push('La propuesta de plan pendiente se ha retirado porque sus datos de partida han cambiado. Puedes generarla de nuevo.')
  Object.assign(data, result, { programs: [...result.programs, ...extra] })
  const ids = new Set(gyms.map((g) => g.id))
  if (local.data.settings[0] && gyms.length && !ids.has(local.data.settings[0].activeGymId ?? '')) data.settings = [{ ...local.data.settings[0], activeGymId: gyms[0].id }]
  const active = programs.find((p) => p.status === 'activo')
  if (active && profile && touched('profile', 'me')) {
    const bad = active.days.flatMap((d) => d.items).filter((i) => { const ex = map.get(i.exerciseId); return ex && personalConflicts(ex, profile).length }).length
    if (bad) notices.push(`${bad === 1 ? 'Un ejercicio' : `${bad} ejercicios`} de tu plan no ${bad === 1 ? 'encaja' : 'encajan'} con tus limitaciones actuales. Revisa tu plan antes de entrenar.`)
  }
  const same = new Set<string>(); for (const g of gyms) { const n = g.name.toLowerCase(); if (same.has(n) && gyms.some((x) => touched('gyms', x.id))) notices.push(`Tienes dos gimnasios llamados «${g.name}». Puedes cambiar el nombre de uno en Arsenal.`); same.add(n) }

  const gap = file.manifest.kind === 'incremental' && !covers(start.state.knows, file.manifest.basedOn ?? {})
  const linked = [start.state.hunterId, file.manifest.hunterId].sort()[0]
  const base: SyncState = { me, counter: Math.max(counter, start.state.counter), hunterId: local.data.profile.length ? linked : file.manifest.hunterId, knows: gap ? start.state.knows : joined(start.state.knows, file.knows), marks: marksOf(book) }
  const nothing = !lines.length && !discarded.length
  const end = refresh(data, nothing && !asks.size ? { ...base, counter: Math.max(start.state.counter, file.knows[me] ?? 0) } : base)
  return { questions: [...asks.values()], lines, notices: [...new Set(notices)], discarded, gap, data, state: end.state }

  function title(e: Entry) { const v = [...e.cells.values()].find((c) => !c.x && (c.val as Obj)?.name)?.val as Obj | undefined; return `${v?.name ?? (e.cells.get('meta')?.val as Obj | undefined)?.title ?? 'Un dato'}` }
  function unitName(c: Cell) { const v = c.val as Obj; return `${v?.name ?? names.ex.get(v?.exerciseId as string)?.name ?? 'Un dato'}` }
  /** Nada entra si no cumple el formato o apunta a datos que no están. */
  function check() {
    const incomplete = () => new Error(file.manifest.kind === 'incremental' ? 'Falta información de un archivo anterior. Pide al otro equipo una transferencia completa. No se ha cambiado nada.' : 'El archivo hace referencia a datos que no contiene. No se ha cambiado nada.')
    for (const s of sessions) if (touched('sessions', s.id) && !programs.some((p) => p.id === s.programId)) throw incomplete()
    const missing = (id: string) => !map.has(id)
    for (const s of sessions) if (touched('sessions', s.id) && s.entries.some((e) => missing(e.exerciseId))) throw incomplete()
    for (const p of programs) if (touched('programs', p.id) && p.days.some((d) => d.items.some((i) => missing(i.exerciseId)))) throw incomplete()
    if (!profile && (programs.length || sessions.length)) throw incomplete()
    const schemas = { profile: S.profileSchema, gyms: S.gymSchema, programs: S.programSchema, sessions: S.sessionSchema } as const
    for (const [t, schema] of Object.entries(schemas)) for (const r of recs.get(t as SharedTable)!.values()) if (touched(t as SharedTable, r.id) && !schema.safeParse(r).success) throw incomplete()
  }
}

/** Las listas de orden solo nombran lo que existe, y lo nombran todo: así ambos equipos llegan al mismo valor. */
function fixOrder(t: SharedTable, cells: Map<string, Cell>) {
  const fix = (u: string, prefix: string, ok: (v: Obj) => boolean, get: (v: unknown) => string[], set: (v: unknown, l: string[]) => unknown) => {
    const c = cells.get(u)
    if (!c || c.x) return
    const have = [...cells].filter(([k, x]) => k.startsWith(prefix) && !x.x && ok(x.val as Obj)).map(([k]) => k.slice(prefix.length)).sort(), was = get(c.val)
    const next = [...was.filter((x) => have.includes(x)), ...have.filter((x) => !was.includes(x))]
    if (canon(next) !== canon(was)) { const val = set(c.val, next); cells.set(u, { ...c, val, h: print(val) }) }
  }
  if (t === 'gyms') fix('orden', 'gear:', () => true, (v) => v as string[], (_, l) => l)
  if (t === 'sessions') fix('orden', 'entry:', () => true, (v) => v as string[], (_, l) => l)
  if (t === 'programs') for (const u of [...cells.keys()].filter((k) => k.startsWith('day:'))) fix(u, 'item:', (v) => v.day === u.slice(4), (v) => (v as { order: string[] }).order, (v, l) => ({ ...(v as Obj), order: l }))
}

/** [nuevos, cambiados, eliminados] */
function changes(before: readonly unknown[], after: readonly unknown[], t: SharedTable): [number, number, number] {
  const flat = (r: unknown) => canon({ ...(r as Obj), updatedAt: undefined }), old = new Map(before.filter((r) => isShared(t, r)).map((r) => [(r as Rec).id, flat(r)]))
  let fresh = 0, edited = 0
  for (const r of after) { const was = old.get((r as Rec).id); old.delete((r as Rec).id); if (was === undefined) fresh++; else if (was !== flat(r)) edited++ }
  return [fresh, edited, old.size]
}
function summary(before: Data, after: Record<SharedTable, unknown[]>): string[] {
  const n = (k: number, one: string, many: string) => (k ? [`${k} ${k === 1 ? one : many}`] : [])
  const p = changes(before.profile, after.profile, 'profile')
  return [...(p[0] ? ['Tu perfil'] : p[1] ? ['Cambios en tu perfil'] : []), ...NAMES.flatMap(([t, a, b, c, d]) => { const [x, y, z] = changes(before[t], after[t], t), g = GONE[t]; return [...n(x, a, b), ...n(y, c, d), ...(g ? n(z, g[0], g[1]) : [])] })]
}
