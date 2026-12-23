/** Teléfonos simulados: guardan solo lo que cada acción les dice. */
import { expect } from 'vitest'
import { createHost, type Platform } from '@hunter/core/bridge'
import { dataSchema, TABLES } from '@hunter/core/transfer/backup'
import { apply, empty, type Changes, type Db } from '@hunter/core/host/state'
import { profile } from '@hunter/core/testing/fixtures'

let n = 0
export type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
/** Un teléfono: base de datos propia, archivos y reloj. */
export function phone(device = 'Móvil') {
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
export type Phone = ReturnType<typeof phone>
export const signUp = (p: Phone) => {
  const { id: _i, createdAt: _c, updatedAt: _u, ...draft } = profile()
  p.act('setup', { profile: draft, gymName: 'Casa', gear: ['mancuernas', 'banco-ajustable', 'chest-press', 'seated-row'] })
  const v = p.view('proposal')
  p.act('approve', { programId: v.id, startDate: v.start })
}
/** Entrena la sesión que toca, pulsando lo mismo que en pantalla. */
export const train = (p: Phone) => {
  const { next } = p.view('home'), { sessionId } = p.act('begin', next)
  for (let i = 0; i < p.view('session', { sessionId }).entries.length; i++) for (;;) {
    const e = p.view('session', { sessionId }).entries[i]
    if (e.allDone) break
    if (e.weight && e.sets[e.current].weight == null) p.act('set', { sessionId, entryId: e.id, set: e.current, weight: 20 })
    p.act('complete', { sessionId, entryId: e.id, set: e.current })
  }
  return { sessionId, ...p.act('finish', { sessionId, recovery: 4, notes: '' }) }
}
