/** La puerta de Android: el teléfono simulado guarda solo lo que cada acción le dice. */
import { expect, it } from 'vitest'
import { call, createHost, type Platform } from '@hunter/core/bridge'
import { dataSchema, TABLES } from '@hunter/core/transfer/backup'
import { apply, empty, LOCAL, type Changes, type Db } from '@hunter/core/host/state'
import { addDays } from '@hunter/core/lib/dates'
import { profile } from '@hunter/core/testing/fixtures'
import { kotlin } from '../scripts/kotlin'

let n = 0
type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
/** Un teléfono: base de datos propia, archivos y reloj. */
function phone(device = 'Móvil') {
  let store: Db = empty(), saved: Any = null, zip = new Map<string, Uint8Array>()
  const clock = { today: '2026-01-05', now: Date.parse('2026-01-05T09:00:00Z') }
  const os: Platform = { uuid: () => `${String(n++).padStart(8, '0')}-test`, name: 'android', device, version: '1', files: { names: () => [...zip.keys()], get: (p) => zip.get(p)!, put: (p, b) => { zip.set(p, b) } } }
  let host = createHost(os)
  const me = {
    clock, get store() { return store }, get files() { return zip }, set files(z) { zip = z },
    day: (iso: string) => { clock.today = iso; clock.now = Date.parse(`${iso}T09:00:00Z`) },
    view: (name: string, input?: unknown): Any => JSON.parse(JSON.stringify(host.view(name, input, clock) ?? null)),
    act: (name: string, input?: unknown): Any => {
      const r = JSON.parse(JSON.stringify(host.act(name, input, clock))) as { changes: Changes; result: Any; notices: string[] }
      if (r.changes.remove?.safety) saved = null
      if (r.changes.put?.safety) saved = r.changes.put.safety[0]
      store = apply(store, r.changes)
      return { ...r.result, notices: r.notices }
    },
    /** Android cerró la aplicación: se empieza otra vez con lo guardado. */
    restart: () => { host = createHost(os); host.load(JSON.parse(JSON.stringify(store))) },
    undo: () => me.act('undo', { copy: saved }),
    send: (to: Any, kind = 'transferencia', peerId?: string) => { zip = new Map(); me.act('export', { kind, peerId }); to.files = zip; to.act('open'); return to.view('preview', { answers: {} }) },
    valid: () => { const { success, error } = dataSchema.safeParse(Object.fromEntries(TABLES.map((t) => [t, store[t]]))); expect(error?.issues ?? []).toEqual([]); expect(success).toBe(true) },
  }
  return me
}
type Phone = ReturnType<typeof phone>
const signUp = (p: Phone) => {
  const { id: _i, createdAt: _c, updatedAt: _u, ...draft } = profile()
  p.act('setup', { profile: draft, gymName: 'Casa', gear: ['mancuernas', 'banco-ajustable', 'chest-press', 'seated-row'] })
  const v = p.view('proposal')
  p.act('approve', { programId: v.id, startDate: v.start })
}
/** Entrena la sesión que toca, pulsando lo mismo que en pantalla. */
const train = (p: Phone) => {
  const { next } = p.view('home'), { sessionId } = p.act('begin', next)
  for (let i = 0; i < p.view('session', { sessionId }).entries.length; i++) for (;;) {
    const e = p.view('session', { sessionId }).entries[i]
    if (e.allDone) break
    if (e.weight && e.sets[e.current].weight == null) p.act('set', { sessionId, entryId: e.id, set: e.current, weight: 20 })
    p.act('complete', { sessionId, entryId: e.id, set: e.current })
  }
  return { sessionId, ...p.act('finish', { sessionId, recovery: 4, notes: '' }) }
}

it('alta, sesión interrumpida y cierre, guardando solo lo indicado', () => {
  const p = phone()
  expect(p.view('boot')).toEqual({ profile: false, sessionId: null })
  signUp(p); p.valid()
  const { next } = p.view('home')
  expect(next.title).toBe('Entrenamiento de hoy')
  const { sessionId } = p.act('begin', next), first = () => p.view('session', { sessionId }).entries[0]
  expect(() => p.act('finish', { sessionId, notes: '' })).toThrow('No hay ninguna serie completada')
  p.act('set', { sessionId, entryId: first().id, set: 0, weight: 22.5, reps: 9, rir: 2 })
  expect(p.act('complete', { sessionId, entryId: first().id, set: 0 }).rest).toBeGreaterThan(0)
  const before = p.view('session', { sessionId })
  p.restart()
  expect(p.view('boot').sessionId).toBe(sessionId)
  expect(p.view('session', { sessionId })).toEqual(before)
  expect(first().sets[0]).toMatchObject({ done: true, text: '22,5 kg × 9', extra: 'RIR 2' })
  expect(first().sets[1].weight).toBe(22.5)
  expect(p.act('begin', next).sessionId).toBe(sessionId)
  p.act('set', { sessionId, entryId: first().id, set: 0, rir: null, done: false })
  expect(first().sets[0]).toMatchObject({ done: false, rir: null })
  p.act('discard', { sessionId })
  expect(p.view('home').next.action).toBe('Empezar')
  const end = train(p)
  expect(end.notices.join()).toContain('Entrenamiento registrado')
  expect(p.view('summary', { sessionId: end.sessionId }).status).toBe('Sesión completada')
  expect(p.view('session', { sessionId: end.sessionId })).toBeNull()
  p.valid()
})
it('las tareas manuales se confirman una vez al día y dejan seguimiento', () => {
  const p = phone(); signUp(p)
  const task = (id: string) => p.view('home').missions.find((m: Any) => m.id === id)
  expect(task('objetivos')).toMatchObject({ done: false, action: 'Ya los he revisado', track: { text: '0 de los últimos 7 días' } })
  expect(task('entrenar')).toMatchObject({ action: null, track: null })
  expect(p.act('check', { missionId: 'recuperacion' }).notices.join()).toContain('Tarea de recuperación: +20 XP')
  expect(p.act('check', { missionId: 'recuperacion' }).notices).toEqual([])
  expect(task('recuperacion')).toMatchObject({ done: true, action: null, track: { text: '1 de los últimos 7 días' } })
  expect(() => p.act('check', { missionId: 'entrenar' })).toThrow('no se puede marcar a mano')
  p.restart(); p.day('2026-01-07')
  expect(task('recuperacion')).toMatchObject({ done: false, action: 'La he cumplido' })
  p.act('check', { missionId: 'recuperacion' })
  expect(task('recuperacion').track.days.map((d: Any) => d.letter + (d.done ? '+' : '')).join(' ')).toBe('J V S D L+ M X+')
  p.day('2026-01-12')
  expect(task('recuperacion').track.text).toBe('1 de los últimos 7 días')
  expect(p.store.checks).toHaveLength(2)
  p.valid()
})
it('sustituye con el equipo libre y no toca el inventario', () => {
  const p = phone(); signUp(p)
  const gyms = JSON.stringify(p.store.gyms), { sessionId } = p.act('begin', p.view('home').next)
  const at = p.view('session', { sessionId }).entries.findIndex((_: unknown, k: number) => { const s = p.view('swap', { sessionId, entryId: p.view('session', { sessionId }).entries[k].id }); return s.gear.length && s.good.length })
  const entryId = p.view('session', { sessionId }).entries[at].id, sheet = p.view('swap', { sessionId, entryId })
  p.act('temp', { itemId: sheet.gear[0].id, status: 'ocupada' })
  expect(p.view('session', { sessionId }).entries[at].swap).toBe(true)
  const pick = p.view('swap', { sessionId, entryId }), choice = (pick.good[0] ?? pick.other[0]).id
  expect([...pick.good, ...pick.other].every((x: Any) => !x.sub.includes(sheet.gear[0].name))).toBe(true)
  expect(p.act('swap', { sessionId, entryId, exerciseId: choice }).index).toBe(at)
  expect(p.view('session', { sessionId }).entries[at].replaced).toMatch(/^En lugar de/)
  expect(JSON.stringify(p.store.gyms)).toBe(gyms)
  p.valid()
})
it('lo entrenado llega al otro equipo, y se puede deshacer', () => {
  const pc = phone('PC'), movil = phone(); signUp(pc)
  const first = pc.send(movil)
  expect(first.fresh).toBe(true)
  movil.act('merge', { answers: {} }); movil.valid(); movil.restart()
  expect(movil.view('home').next.name).toBe(pc.view('home').next.name)
  train(movil); movil.day(addDays('2026-01-05', 2)); train(movil)
  pc.day('2026-01-08')
  const back = movil.send(pc, 'incremental', movil.view('transfer').peers[0].id)
  expect(back.lines.join()).toContain('2 entrenamientos nuevos')
  expect(back.stranger).toBeNull()
  pc.act('merge', { answers: {} }); pc.valid(); pc.restart()
  expect(pc.store.sessions.map((s) => s.id).sort()).toEqual(movil.store.sessions.map((s) => s.id).sort())
  expect(pc.view('transfer').undo).toBeTruthy()
  pc.undo(); pc.restart(); pc.valid()
  expect(pc.store.sessions).toEqual([])
  expect(pc.view('transfer').undo).toBeNull()
  // Tras deshacer, el mismo archivo se puede volver a recibir.
  expect(movil.send(pc).lines.join()).toContain('2 entrenamientos nuevos')
})
it('pregunta cuando el mismo dato cambió en los dos equipos', () => {
  const a = phone('A'), b = phone('B'); signUp(a); a.send(b); b.act('merge', { answers: {} })
  const { sessionId } = train(a); a.send(b); b.act('merge', { answers: {} })
  for (const [p, t] of [[a, 'uno'], [b, 'dos']] as const) { const s = JSON.parse(JSON.stringify(p.store)); s.sessions[0].notes = t; p.act('settings', {}); Object.assign(p.store, s); p.restart() }
  const q = a.send(b)
  expect(sessionId).toBeTruthy()
  expect(q.pending).toBe(1)
  expect(() => b.act('merge', { answers: {} })).toThrow('Falta resolver'); b.act('merge', { answers: { [q.questions[0].id]: q.questions[0].options[1].value } })
  expect(b.view('transfer').conflicts).toHaveLength(1)
})
it('un respaldo sustituye los datos y con sesión abierta no se combina', () => {
  const p = phone(), other = phone('Otro'); signUp(p); train(p)
  const v = p.send(other, 'respaldo')
  expect(v.restore.replaces).toBe(false)
  other.act('restore'); other.restart(); other.valid()
  expect(other.store.sessions).toHaveLength(1)
  other.day('2026-01-07'); other.act('begin', other.view('home').next)
  expect(p.send(other).blocked).toMatch(/Termina o descarta/)
  expect(() => other.act('merge', { answers: {} })).toThrow('Termina o descarta')
})
it('por la puerta de texto, los errores vuelven como texto', () => {
  const os: Platform = { uuid: () => String(n++), name: 'android', device: 'x', version: '1' }, at = { now: 1, today: '2026-01-05' }
  const run = (op: 'view' | 'act' | 'info' | 'load', name: string, input = '{}') => JSON.parse(call(op, name, input, at, os))
  expect(run('view', 'toString').error).toMatch(/desconocida/)
  expect(run('act', 'approve', '{"programId":"x"}').error).toBeTypeOf('string')
  expect(run('view', 'boot').ok.profile).toBe(false)
  expect(run('info', '').ok.exercises).toBeGreaterThan(50)
  expect(LOCAL.length).toBe(5)
  for (const id of ['prensa', 'press-banca']) expect(run('view', 'figure', JSON.stringify({ exerciseId: id })).ok.frames.length).toBe(17)
})
it('genera las clases Kotlin de todos los esquemas', () => {
  const code = kotlin('p')
  for (const c of ['Profile', 'Program', 'Session', 'Report', 'Gym', 'Gear', 'Settings', 'XpEvent']) expect(code).toContain(`data class ${c}(`)
  expect(code).not.toContain('undefined')
  const names = [...code.matchAll(/^(?:enum|data) class (\w+)/gm)].map((m) => m[1])
  expect(new Set(names).size).toBe(names.length)
})
