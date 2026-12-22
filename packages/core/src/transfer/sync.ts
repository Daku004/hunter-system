/**
 * Marcas de cambios. Cada equipo tiene un identificador y un contador; cada unidad guarda qué contador
 * de cada equipo ha visto. Así se sabe qué versión incluye a la otra sin mirar ningún reloj.
 */
import type { Env } from '@hunter/core/env'
import { isShared, print, SHARED, split, type Data, type Rec, type SharedTable, type Units } from './units'

export type Vector = Record<string, number>
/** `x`: la unidad se borró. `h`: huella del último valor conocido. */
export interface Mark { t: SharedTable; id: string; u: string; v: Vector; h?: string; x?: boolean }
export interface SyncState { me: string; hunterId: string; counter: number; knows: Vector; marks: Mark[] }

export interface Cell { v: Vector; h?: string; val?: unknown; x?: boolean }
export type Cells = Map<string, Cell>
export interface Entry { t: SharedTable; id: string; cells: Cells }
export type Book = Map<string, Entry>

export const newState = (env: Env, platform: string): SyncState => ({ me: env.id(`${platform}-`), hunterId: env.id('h-'), counter: 0, knows: {}, marks: [] })
/** Mismos datos y marcas con otra identidad: evita repetir contadores después de volver atrás. */
export const reborn = (s: SyncState, env: Env, platform: string): SyncState => ({ ...s, me: env.id(`${platform}-`), counter: 0 })

export const covers = (big: Vector, small: Vector) => Object.entries(small).every(([k, n]) => (big[k] ?? 0) >= n)
export const joined = (a: Vector, b: Vector): Vector => { const out = { ...a }; for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, n); return out }

export const keyOf = (t: string, id: string) => `${t}|${id}`
export const rootOf = (t: SharedTable) => (t === 'profile' ? 'personal' : 'meta')
export const alive = (e: Entry | undefined) => { const c = e?.cells.get(rootOf(e.t)); return !!c && !c.x }
export const unitsOf = (e: Entry): Units => new Map([...e.cells].filter(([, c]) => !c.x).map(([u, c]) => [u, c.val]))
export const marksOf = (book: Book): Mark[] => [...book.values()].flatMap((e) => [...e.cells].map(([u, c]) => ({ t: e.t, id: e.id, u, v: c.v, ...(c.x ? { x: true } : { h: c.h }) })))

export const entryIn = (book: Book, t: SharedTable, id: string): Entry => {
  const k = keyOf(t, id)
  let e = book.get(k)
  if (!e) book.set(k, (e = { t, id, cells: new Map() }))
  return e
}

/** Pone al día las marcas comparando los datos con la última huella. No hace falta registrar cada acción. */
export function refresh(data: Data, state: SyncState): { state: SyncState; book: Book } {
  const book: Book = new Map(), n = state.counter + 1, old = new Map(state.marks.map((m) => [`${m.t}|${m.id}|${m.u}`, m]))
  let used = false
  for (const t of SHARED) for (const r of data[t] as Rec[]) {
    if (!isShared(t, r)) continue
    const e = entryIn(book, t, r.id)
    for (const [u, val] of split(t, r)) {
      const k = `${t}|${r.id}|${u}`, m = old.get(k), h = print(val)
      old.delete(k)
      if (m && !m.x && m.h === h) e.cells.set(u, { v: m.v, h, val })
      else { used = true; e.cells.set(u, { v: { ...m?.v, [state.me]: n }, h, val }) }
    }
  }
  for (const m of old.values()) {
    if (!m.x) used = true
    entryIn(book, m.t, m.id).cells.set(m.u, { v: m.x ? m.v : { ...m.v, [state.me]: n }, x: true })
  }
  const counter = used ? n : state.counter
  return { book, state: { ...state, counter, knows: counter ? joined(state.knows, { [state.me]: counter }) : state.knows, marks: marksOf(book) } }
}
