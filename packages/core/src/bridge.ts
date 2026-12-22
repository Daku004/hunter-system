/**
 * Puerta única para plataformas que no son JavaScript. Entra y sale texto JSON.
 * `load` entrega los datos guardados; `view` devuelve lo que muestra una pantalla; `act` aplica una acción
 * y devuelve qué hay que guardar. Si la plataforma no consigue guardarlo, vuelve a llamar a `load`.
 */
import { BASE_EXERCISES } from './data/exercises'
import type { Env } from './env'
import { actions, type Outcome } from './host/actions'
import { apply, empty, type Changes, type Ctx, type Db, type Platform } from './host/state'
import { views } from './host/views'
import { BACKUP_VERSION } from './transfer/backup'
import { CATALOG_VERSION, FORMAT_VERSION, RULES_VERSION } from './transfer/package'

export type { Platform }
/** Cada plataforma abre uno; las pruebas, tantos como equipos simulen. */
export function createHost(os: Platform) {
  let db: Db = empty()
  const opened: Ctx['opened'] = {}
  const run = <T,>(when: Pick<Env, 'now' | 'today'>, fn: (c: Ctx) => T): T => {
    const c: Ctx = { db, os, opened: { ...opened }, env: { now: when.now, today: when.today, id: (p) => p + os.uuid() } }, out = fn(c)
    opened.pkg = c.opened.pkg; opened.backup = c.opened.backup
    return out
  }
  const own = <T extends object>(set: T, name: string): T[keyof T] => { if (!Object.hasOwn(set, name)) throw new Error(`Operación desconocida: ${name}`); return set[name as keyof T] }
  return {
    info: () => ({ schema: BACKUP_VERSION, rules: RULES_VERSION, catalog: CATALOG_VERSION, format: FORMAT_VERSION, exercises: BASE_EXERCISES.length }),
    load: (data: Partial<Db>) => { db = { ...empty(), ...data } },
    view: (name: string, input: unknown, when: Pick<Env, 'now' | 'today'>) => run(when, (c) => (own(views, name) as (c: Ctx, i: unknown) => unknown)(c, input ?? {})),
    act: (name: string, input: unknown, when: Pick<Env, 'now' | 'today'>) => run(when, (c) => {
      const out = (own(actions, name) as (c: Ctx, i: unknown) => Outcome)(c, input ?? {})
      // Sin campos vacíos ni objetos compartidos: exactamente lo que se guardará.
      const changes = JSON.parse(JSON.stringify(out.changes ?? {})) as Changes
      db = apply(db, changes)
      return { changes, result: out.result ?? null, notices: out.notices ?? [] }
    }),
  }
}
export type Host = ReturnType<typeof createHost>

let host: Host | undefined
/** Los errores previstos vuelven como texto para el usuario. */
export function call(op: 'info' | 'load' | 'view' | 'act', name: string, input: string, when: Pick<Env, 'now' | 'today'>, os: Platform): string {
  try {
    host ??= createHost(os)
    const i: unknown = JSON.parse(input)
    return JSON.stringify({ ok: (op === 'info' ? host.info() : op === 'load' ? host.load(i as Partial<Db>) : host[op](name, i, when)) ?? null })
  } catch (e) {
    return JSON.stringify({ error: e instanceof Error ? e.message : 'Error desconocido.' })
  }
}
