/**
 * Archivo .hunter: un ZIP con manifest.json, data/*.json y media/*. Aquí se decide su contenido y se valida;
 * comprimir y descomprimir es cosa de cada plataforma.
 */
import { z } from 'zod'
import type { Env } from '@hunter/core/env'
import { fromBase64, fromBytes, sha256, toBase64, toBytes } from '@hunter/core/lib/bytes'
import { BACKUP_VERSION, dataSchema, TABLES, type Backup } from './backup'
import { alive, covers, entryIn, keyOf, refresh, type Book, type Mark, type SyncState, type Vector } from './sync'
import { isShared, print, SHARED, split, type Data, type Rec, type SharedTable } from './units'

export const FORMAT = 'hunter-transfer', FORMAT_VERSION = 1, RULES_VERSION = 1, CATALOG_VERSION = 2
export const LIMITS = { files: 3000, total: 200_000_000 }
export const KINDS = ['respaldo', 'transferencia', 'incremental'] as const
export type Kind = (typeof KINDS)[number]
export type Files = Record<string, Uint8Array>
/** Huella de un archivo. Cada plataforma puede dar la suya, más rápida. */
export type Hash = (b: Uint8Array) => string

const count = z.number().int().nonnegative()
const install = z.string().regex(/^[a-z]{1,12}-[\w-]{4,80}$/), vector = z.record(install, count)
export const PATH = /^(manifest\.json|data\/[A-Za-z]{2,30}\.json|media\/[0-9a-f]{64}\.(jpg|png))$/
const manifestSchema = z.object({
  format: z.literal(FORMAT), formatVersion: z.number().int(), schemaVersion: z.number().int(), rulesVersion: z.number().int(), catalogVersion: z.number().int(),
  kind: z.enum(KINDS), exportedAt: z.string().max(40), hunterId: z.string().min(3).max(90),
  installation: z.object({ id: install, platform: z.string().max(20), appVersion: z.string().max(20), name: z.string().max(40) }),
  /** Para reconocer el archivo antes de combinarlo. */
  about: z.object({ alias: z.string().max(40), sessions: count, from: z.string().max(10).optional(), to: z.string().max(10).optional() }),
  knows: vector, basedOn: vector.optional(),
  files: z.array(z.object({ path: z.string().regex(PATH), bytes: count, sha256: z.string().regex(/^[0-9a-f]{64}$/) })).max(LIMITS.files),
})
export type Manifest = z.infer<typeof manifestSchema>
const markSchema = z.object({ t: z.enum(SHARED), id: z.string().min(1).max(120), u: z.string().min(1).max(140), v: vector, x: z.literal(true).optional() })
export interface Package { manifest: Manifest; data: Data; book: Book; marks: Mark[]; knows: Vector }

export interface Device { name: string; platform: string; appVersion: string }
interface Request { data: Data; state: SyncState; kind: Kind; device: Device; env: Env; peerKnows?: Vector; hash?: Hash }

/** Contenido del archivo y estado de marcas que hay que guardar junto con él. */
export function writePackage({ data, state, kind, device, env, peerKnows, hash = sha256 }: Request): { files: Files; state: SyncState; records: number } {
  if (!data.profile.length) throw new Error('Todavía no hay datos que exportar.')
  if (kind === 'incremental' && !peerKnows) throw new Error('Ese equipo aún no ha enviado ningún archivo. Usa una transferencia completa.')
  const now = refresh(data, state), files: Files = {}
  // Se omite solo lo que el otro equipo confirmó conocer en su último archivo.
  const send = [...now.book.values()].filter((e) => kind !== 'incremental' || [...e.cells.values()].some((c) => !covers(peerKnows!, c.v)))
  const ids = new Set(send.map((e) => keyOf(e.t, e.id)))
  const out = Object.fromEntries(TABLES.map((t) => {
    if (kind === 'respaldo') return [t, data[t]]
    if (t === 'settings') return [t, []]
    return [t, (data[t] as Rec[]).filter((r) => isShared(t, r) && ids.has(keyOf(t, r.id)))]
  })) as unknown as Data

  const media = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(media)
    if (!v || typeof v !== 'object') return v
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      const m = k === 'photo' && typeof x === 'string' && /^data:image\/(jpeg|png);base64,(.+)$/.exec(x)
      if (!m) return [k, media(x)]
      const bytes = fromBase64(m[2]), path = `media/${hash(bytes)}.${m[1] === 'png' ? 'png' : 'jpg'}`
      files[path] = bytes
      return [k, path]
    }))
  }
  for (const t of TABLES) if (out[t].length) files[`data/${t}.json`] = toBytes(JSON.stringify(media(out[t])))
  const marks = send.flatMap((e) => [...e.cells].map(([u, c]) => ({ t: e.t, id: e.id, u, v: c.v, ...(c.x ? { x: true } : {}) })))
  files['data/sync.json'] = toBytes(JSON.stringify(marks))

  const dates = data.sessions.filter((s) => s.status !== 'activa').map((s) => s.date).sort()
  const manifest: Manifest = {
    format: FORMAT, formatVersion: FORMAT_VERSION, schemaVersion: BACKUP_VERSION, rulesVersion: RULES_VERSION, catalogVersion: CATALOG_VERSION,
    kind, exportedAt: new Date(env.now).toISOString(), hunterId: now.state.hunterId, installation: { id: now.state.me, ...device },
    about: { alias: data.profile[0].alias, sessions: dates.length, ...(dates.length ? { from: dates[0], to: dates.at(-1) } : {}) },
    knows: now.state.knows, ...(kind === 'incremental' ? { basedOn: peerKnows } : {}),
    files: Object.entries(files).map(([path, b]) => ({ path, bytes: b.length, sha256: hash(b) })),
  }
  files['manifest.json'] = toBytes(JSON.stringify(manifest))
  return { files, state: now.state, records: send.length }
}

const DAMAGED = 'El archivo está dañado o incompleto. No se ha cambiado nada.'
/** Lee y valida todo antes de devolver nada. */
export function readPackage(files: Files, hash: Hash = sha256): Package {
  const damaged = (): never => { throw new Error(DAMAGED) }
  const json = (path: string): unknown => { try { return JSON.parse(fromBytes(files[path])) } catch { return damaged() } }
  if (!Object.hasOwn(files, 'manifest.json')) throw new Error('El archivo no es de HUNTER SYSTEM.')
  const raw = json('manifest.json') as Partial<Manifest> | null
  if (raw?.format !== FORMAT) throw new Error('El archivo no es de HUNTER SYSTEM.')
  if ([[raw.formatVersion, FORMAT_VERSION], [raw.schemaVersion, BACKUP_VERSION], [raw.catalogVersion, CATALOG_VERSION]].some(([a, b]) => Number(a) > b!)) throw new Error('El archivo se creó con una versión más reciente. Actualiza la aplicación en este equipo.')
  const parsed = manifestSchema.safeParse(raw)
  if (!parsed.success) return damaged()
  const manifest = parsed.data, listed = new Map(manifest.files.map((f) => [f.path, f])), names = Object.keys(files).filter((n) => n !== 'manifest.json')
  if (listed.size !== manifest.files.length || listed.size !== names.length || listed.has('manifest.json')) damaged()
  for (const n of names) { const f = listed.get(n); if (!f || f.bytes !== files[n].length || f.sha256 !== hash(files[n])) damaged() }

  const photos = new Map<string, string>()
  const media = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(media)
    if (!v || typeof v !== 'object') return v
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (k !== 'photo' || typeof x !== 'string' || !x.startsWith('media/')) return [k, media(x)]
      if (!Object.hasOwn(files, x)) damaged()
      if (!photos.has(x)) photos.set(x, `data:image/${x.endsWith('.png') ? 'png' : 'jpeg'};base64,${toBase64(files[x])}`)
      return [k, photos.get(x)]
    }))
  }
  const shape = dataSchema.safeParse(Object.fromEntries(TABLES.map((t) => [t, Object.hasOwn(files, `data/${t}.json`) ? media(json(`data/${t}.json`)) : []])))
  const marks = Object.hasOwn(files, 'data/sync.json') ? z.array(markSchema).safeParse(json('data/sync.json')) : undefined
  if (!shape.success || !marks?.success) return damaged()
  const data = shape.data
  for (const t of TABLES) if (new Set(data[t].map((x) => x.id)).size !== data[t].length) damaged()
  if (data.programs.filter((p) => p.status === 'activo').length > 1 || (manifest.kind !== 'incremental' && !data.profile.length)) damaged()

  // Cada dato debe tener su marca, y cada marca su dato (salvo los borrados).
  const book: Book = new Map()
  for (const m of marks.data) {
    const { cells } = entryIn(book, m.t, m.id)
    if (cells.has(m.u) || !covers(manifest.knows, m.v)) damaged()
    cells.set(m.u, { v: m.v, ...(m.x ? { x: true } : {}) })
  }
  let live = 0
  for (const t of SHARED) for (const r of data[t] as Rec[]) {
    if (!isShared(t, r)) { if (manifest.kind !== 'respaldo') damaged(); continue }
    for (const [u, val] of split(t as SharedTable, r)) {
      const c = book.get(keyOf(t, r.id))?.cells.get(u)
      if (!c || c.x) return damaged()
      c.val = val; c.h = print(val); live++
    }
  }
  if (live !== marks.data.filter((m) => !m.x).length) damaged()
  for (const e of book.values()) if (!alive(e) && [...e.cells.values()].some((c) => !c.x)) damaged()
  return { manifest, data, book, knows: manifest.knows, marks: marks.data.map((m) => ({ ...m, ...(m.x ? {} : { h: book.get(keyOf(m.t, m.id))!.cells.get(m.u)!.h }) })) }
}
/** Un respaldo .hunter, con la misma forma que los .json anteriores, para restaurarlo entero. */
export const asBackup = (p: Package): Backup => ({ app: 'hunter-system', version: BACKUP_VERSION, exportedAt: p.manifest.exportedAt, data: p.data })
