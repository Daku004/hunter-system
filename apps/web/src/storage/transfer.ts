/** Archivos .hunter en este navegador: ZIP, marcas de cambios y guardado de la combinación. */
import { unzip, zip, type Unzipped } from 'fflate'
import { merge, type MergeResult } from '@hunter/core/transfer/merge'
import { asBackup, LIMITS, PATH, readPackage, writePackage, type Files, type Kind, type Package } from '@hunter/core/transfer/package'
import { passwordProblem } from '@hunter/core/transfer/lock'
import { TABLES, type Backup } from '@hunter/core/transfer/backup'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { env } from '@/lib/env'
import { syncRewards } from './actions'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { PLATFORM, readState, saveState, syncTables } from './marks'
import { isLocked, lock, unlock } from './lock'
import { db, type Peer } from './db'

export type { Package }
const APP_VERSION = '1.2.0'
const readAll = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))) as unknown as Backup['data']
export const renameDevice = async (name: string) => { await db.transaction('rw', syncTables, async () => { if (!(await db.sync.get('me'))) await saveState(await readState()); await db.sync.update('me', { name: name.trim().slice(0, 40) || 'Navegador' }) }) }

// ── Exportar
/** Con `secret`, el archivo sale cifrado. La contraseña no se guarda en ningún sitio. */
export async function exportPackage(kind: Kind, peer?: Peer, secret?: { password: string; repeat: string }): Promise<{ file: File; records: number }> {
  const e = env(), problem = secret && passwordProblem(secret.password, secret.repeat)
  if (problem) throw new Error(problem)
  const out = await db.transaction('rw', [...TABLES.map((t) => db.table(t)), ...syncTables], async () => {
    const state = await readState(), name = (await db.sync.get('me'))?.name ?? 'Navegador'
    const r = writePackage({ data: await readAll(), state, kind, device: { name, platform: PLATFORM, appVersion: APP_VERSION }, env: e, peerKnows: peer?.knows })
    await saveState(r.state)
    return r
  })
  if (!out.records) throw new Error('No hay nada nuevo para ese equipo.')
  // Las fotos ya vienen comprimidas.
  const plain = await new Promise<Uint8Array>((ok, no) => zip(Object.fromEntries(Object.entries(out.files).map(([p, b]) => [p, [b, { level: p.startsWith('media/') ? 0 : 6 }]])) as never, (err, d) => (err ? no(new Error('No se pudo crear el archivo.')) : ok(d))))
  const bytes = secret ? await lock(plain, secret.password) : plain
  const label = { respaldo: 'respaldo', transferencia: 'transferencia', incremental: 'novedades' }[kind]
  return { file: new File([bytes as BlobPart], `hunter-${label}-${e.today}.hunter`, { type: 'application/octet-stream' }), records: out.records }
}

// ── Abrir
export type Opened = { type: 'hunter'; pkg: Package; backup?: Backup } | { type: 'json'; backup: Backup }
/** El archivo pide contraseña y no se ha dado ninguna. */
export class NeedsPassword extends Error {}
export async function openFile(f: File, password?: string): Promise<Opened> {
  if (f.size > LIMITS.total) throw new Error('El archivo es demasiado grande.')
  let bytes = new Uint8Array(await f.arrayBuffer())
  if (isLocked(bytes)) {
    if (password === undefined) throw new NeedsPassword('El archivo pide contraseña.')
    bytes = new Uint8Array(await unlock(bytes, password))
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    if (bytes[0] !== 0x7b) throw new Error('El archivo no es de HUNTER SYSTEM.')
    return { type: 'json', backup: parseBackup(new TextDecoder().decode(bytes)) }
  }
  const pkg = readPackage(await unpack(bytes))
  return { type: 'hunter', pkg, ...(pkg.manifest.kind === 'respaldo' ? { backup: parseBackup(JSON.stringify(asBackup(pkg))) } : {}) }
}
/** Solo descomprime rutas conocidas y dentro de los límites declarados. */
function unpack(bytes: Uint8Array): Promise<Files> {
  let total = 0, bad = ''
  const seen = new Set<string>()
  return new Promise((ok, no) => {
    const damaged = () => no(new Error('El archivo está dañado o incompleto. No se ha cambiado nada.'))
    try {
      unzip(bytes, {
        filter: (x) => {
          total += x.originalSize
          if (!PATH.test(x.name) || seen.has(x.name)) bad = 'raro'
          if (seen.size >= LIMITS.files || total > LIMITS.total) bad = 'grande'
          seen.add(x.name)
          return !bad
        },
      }, (err, d: Unzipped) => (bad === 'grande' ? no(new Error('El archivo es demasiado grande.')) : err || bad ? damaged() : ok(d)))
    } catch { damaged() }
  })
}

// ── Combinar
export const preview = async (pkg: Package, answers: Record<string, string>): Promise<MergeResult> =>
  db.transaction('r', [...TABLES.map((t) => db.table(t)), ...syncTables], async () => merge({ data: await readAll(), state: await readState() }, pkg, answers, env()))

/** Combina y guarda todo o nada, con copia previa para deshacer. */
export async function applyMerge(pkg: Package, answers: Record<string, string>): Promise<MergeResult> {
  const e = env(), from = pkg.manifest.installation
  const r = await db.transaction('rw', [...TABLES.map((t) => db.table(t)), ...syncTables, db.safety, db.peers, db.conflicts], async () => {
    const data = await readAll(), state = await readState(), out = merge({ data, state }, pkg, answers, e)
    if (out.questions.some((q) => !q.options.some((o) => o.value === answers[q.id]))) throw new Error('Falta resolver algún conflicto.')
    if (out.lines.length || out.discarded.length) await db.safety.put({ id: 'ultima', at: e.now, json: JSON.stringify(await createBackup()), sync: state })
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkAdd(out.data[t] as never[]) }
    await saveState(out.state)
    if (from.id !== out.state.me) await db.peers.put({ id: from.id, name: from.name, platform: from.platform, knows: pkg.knows, at: e.now })
    await db.conflicts.bulkAdd(out.discarded.map((d) => ({ ...d, id: e.id('x-'), at: e.now })))
    const settings = await db.settings.get('settings')
    if (!settings?.activeGymId && out.data.gyms.length) await db.settings.put({ ...DEFAULT_SETTINGS, ...settings, activeGymId: out.data.gyms[0].id })
    return out
  })
  await syncRewards()
  return r
}
/** Sustituye todo por un respaldo. Con marcas propias si el archivo las trae. */
export const restoreOpened = (o: Opened) => restoreBackup(o.backup!, { sync: o.type === 'hunter' ? { me: '', counter: 0, hunterId: o.pkg.manifest.hunterId, knows: o.pkg.knows, marks: o.pkg.marks } : undefined })
