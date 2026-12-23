/** Archivos .hunter a través de la base de datos real del navegador. */
import 'fake-indexeddb/auto'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { beforeEach, expect, it, vi } from 'vitest'
import * as A from '@/storage/actions'
import * as G from '@/storage/arsenal'
import { createBackup, restoreBackup, undoRestore, wipeAll } from '@/storage/backup'
import { db } from '@/storage/db'
import { applyMerge, exportPackage, NeedsPassword, openFile, preview, renameDevice, restoreOpened, type Package } from '@/storage/transfer'
import { today } from '@/lib/env'
import { isLocked, unlock } from '@/storage/lock'
import vector from '../../../spec/lock/lock.json'
import { GEAR } from '@hunter/core/data/equipment'
import { profile } from '@hunter/core/testing/fixtures'

vi.setConfig({ testTimeout: 20_000 })
const clear = () => Promise.all(db.tables.map((t) => t.clear()))
type Dump = Record<string, unknown[]>
const dump = async (): Promise<Dump> => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()])))
/** Cambia de equipo: guarda la base actual y carga la del otro. */
const load = async (d: Dump) => { await clear(); for (const [t, rows] of Object.entries(d)) await db.table(t).bulkAdd(rows) }
const open = async (f: File): Promise<Package> => { const o = await openFile(f); if (o.type !== 'hunter') throw new Error('json'); return o.pkg }
const train = async (i: number, reps = 10) => { const p = (await db.programs.where('status').equals('activo').first())!, id = await A.startSession(p, p.schedule[i]); await A.patchSession(id, (s) => s.entries.forEach((e) => e.sets.forEach((x) => { x.done = true; x.reps = reps }))); await A.finishSession(id, { notes: '', recovery: 4 }); return id }
const total = async () => (await db.xp.toArray()).reduce((a, x) => a + x.amount, 0)

beforeEach(async () => {
  await clear(); await G.setupGym('Casa', GEAR.map((g) => g.id), 'kg'); await A.saveProfile(profile())
  await A.approveProgram((await A.proposeFresh()).id, today()); await renameDevice('PC')
})

it('pasa a un equipo vacío, entrena allí y vuelve solo con lo nuevo', async () => {
  await train(0); const f = (await exportPackage('transferencia')).file, pc = await dump()
  expect(f.name).toMatch(/^hunter-transferencia-\d{4}-\d\d-\d\d\.hunter$/)
  await clear()
  const pkg = await open(f); expect((await preview(pkg, {})).lines).toContain('1 entrenamiento nuevo'); expect(await db.sessions.count()).toBe(0)
  await applyMerge(pkg, {}); await renameDevice('Móvil')
  expect((await db.settings.get('settings'))?.activeGymId).toBe((await db.gyms.toArray())[0].id); expect(await total()).toBe((pc.xp as { amount: number }[]).reduce((a, x) => a + x.amount, 0))
  const id = await train(1), peer = (await db.peers.toArray())[0]; expect(peer.name).toBe('PC')
  const back = (await exportPackage('incremental', peer)).file; expect(back.size).toBeLessThan(f.size * 0.7)
  const phone = await dump()
  await load(pc); const p = (await db.programs.toArray())[0]
  await A.updateItem(p.id, p.days[0].id, p.days[0].items[0].id, { weightKg: 44, weightSource: 'manual' }, 'x')
  const r = await applyMerge(await open(back), {})
  expect(r.questions).toEqual([]); expect(await db.sessions.get(id)).toBeTruthy(); expect((await db.programs.toArray())[0].days[0].items[0].weightKg).toBe(44)
  // Importar otra vez el mismo archivo no cambia nada ni borra la copia para deshacer.
  const before = await createBackup(), safe = await db.safety.get('ultima'); expect((await applyMerge(await open(back), {})).lines).toEqual([])
  expect({ ...(await createBackup()), exportedAt: '' }).toEqual({ ...before, exportedAt: '' }); expect(await db.safety.get('ultima')).toEqual(safe)
  const all = (await exportPackage('transferencia')).file, xp = await total(); await load(phone); await applyMerge(await open(all), {}); expect(await total()).toBe(xp)
})
it('un conflicto sin resolver no guarda nada; resuelto, deja constancia y se puede deshacer', async () => {
  const f0 = (await exportPackage('transferencia')).file, pc = await dump(), set = async (kg: number) => { const p = (await db.programs.toArray())[0]; await A.updateItem(p.id, p.days[0].id, p.days[0].items[0].id, { weightKg: kg, weightSource: 'manual' }, `a ${kg}`) }, weight = async () => (await db.programs.toArray())[0].days[0].items[0].weightKg
  await clear(); await applyMerge(await open(f0), {}); await set(50); const f1 = (await exportPackage('transferencia')).file
  await load(pc); await set(60); const pkg = await open(f1), q = (await preview(pkg, {})).questions
  expect(q).toHaveLength(1); const before = await createBackup()
  await expect(applyMerge(pkg, {})).rejects.toThrow('Falta resolver'); expect((await createBackup()).data).toEqual(before.data); expect(await db.peers.count()).toBe(0)
  await applyMerge(pkg, { [q[0].id]: 'file' }); expect(await weight()).toBe(50); expect((await db.conflicts.toArray())[0].discarded).toContain('60')
  const me = (await db.sync.get('me'))!.me; await undoRestore(); expect(await weight()).toBe(60); expect(await db.conflicts.count()).toBe(0); expect((await db.sync.get('me'))!.me).not.toBe(me); expect((await db.sync.get('me'))!.name).toBe('PC')
  expect((await preview(pkg, {})).questions).toHaveLength(1)
})
it('el respaldo restaura todo, con ajustes; borrar todo y volver a importar no borra nada', async () => {
  await train(0); await A.saveSettings({ restSound: false }); const f = (await exportPackage('respaldo')).file, was = await createBackup()
  await wipeAll(); expect(await db.marks.count()).toBe(0)
  const o = await openFile(f); await restoreOpened(o); expect((await createBackup()).data).toEqual(was.data)
  await train(1); await applyMerge((o as { pkg: Package }).pkg, {}); expect(await db.sessions.count()).toBe(2)
  // Los .json anteriores siguen valiendo.
  const j = await openFile(new File([JSON.stringify(was)], 'x.json')); expect(j.type).toBe('json'); await restoreOpened(j); expect(await db.sessions.count()).toBe(1)
  await restoreBackup(was); await undoRestore()
})
it('sin novedades lo dice, y excluir un duplicado lo aparta sin borrarlo', async () => {
  await exportPackage('transferencia'); const me = (await db.sync.get('me'))!
  await expect(exportPackage('incremental', { id: 'x', name: 'x', platform: 'web', knows: me.knows, at: 1 })).rejects.toThrow('No hay nada nuevo')
  const id = await train(0); await A.excludeSession(id, true); expect((await db.sessions.get(id))!.excluded).toBe(true); await A.excludeSession(id, false); expect('excluded' in (await db.sessions.get(id))!).toBe(false)
})
it('rechaza archivos dañados, ajenos o con rutas extrañas sin tocar los datos', async () => {
  const f = (await exportPackage('transferencia')).file, bytes = new Uint8Array(await f.arrayBuffer()), was = await createBackup(), file = (b: Uint8Array) => new File([b as BlobPart], 'x.hunter')
  const cut = bytes.slice(0, bytes.length / 2), flip = bytes.slice(); flip[Math.floor(bytes.length / 3)] ^= 255
  for (const b of [cut, flip, strToU8('hola'), new Uint8Array(), strToU8('{"app":"otra"}'), zipSync({ 'a.txt': strToU8('x') }), zipSync({ ...unzipSync(bytes), '../fuera.json': strToU8('[]') }), zipSync({ ...unzipSync(bytes), 'data/notes.json': strToU8('[]') })])
    await expect(openFile(file(b))).rejects.toThrow(/dañado|no es|límite|grande/)
  // Un ZIP que dice ocupar muchísimo se descarta antes de descomprimirlo.
  const bomb = zipSync({ 'data/notes.json': new Uint8Array(1000) }), v = new DataView(bomb.buffer, bomb.byteOffset); for (let i = 0; i < bomb.length - 4; i++) if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 4_000_000_000, true)
  await expect(openFile(file(bomb))).rejects.toThrow(/grande|dañado/)
  const many = zipSync(Object.fromEntries(Array.from({ length: 3001 }, (_, i) => [`media/${String(i).padStart(64, '0')}.jpg`, new Uint8Array()])))
  await expect(openFile(file(many))).rejects.toThrow('demasiado grande')
  expect((await createBackup()).data).toEqual(was.data)
})
it('un archivo con contraseña solo se abre con ella', async () => {
  await train(0); const password = 'Contraseña ñandú 🔒', secret = { password, repeat: password }
  await expect(exportPackage('transferencia', undefined, { password: 'corta', repeat: 'corta' })).rejects.toThrow('al menos 8')
  await expect(exportPackage('transferencia', undefined, { password, repeat: 'otra cosa' })).rejects.toThrow('no coinciden')
  const f = (await exportPackage('transferencia', undefined, secret)).file, bytes = new Uint8Array(await f.arrayBuffer()), file = (b: Uint8Array) => new File([b as BlobPart], 'x.hunter')
  expect(isLocked(bytes)).toBe(true); expect(new TextDecoder('latin1').decode(bytes)).not.toContain('manifest.json')
  const changed = (i: number, v: number) => { const b = bytes.slice(); b[i] = v; return b }
  await expect(openFile(f)).rejects.toBeInstanceOf(NeedsPassword)
  for (const [b, k] of [[bytes, 'otra'], [bytes, ''], [bytes.slice(0, -1), password], [bytes.slice(0, 30), password], [changed(8, 0x7f), password], [changed(20, bytes[20] ^ 1), password]] as const) await expect(openFile(file(b), k)).rejects.toThrow(/dañado/)
  await clear(); const o = await openFile(f, password.normalize('NFD')); if (o.type !== 'hunter') throw new Error('json')
  await applyMerge(o.pkg, {}); expect(await db.sessions.count()).toBe(1)
})
it('abre el archivo cifrado de referencia, que Android también abre', async () => {
  expect(new TextDecoder().decode(await unlock(Uint8Array.from(atob(vector.file), (c) => c.charCodeAt(0)), vector.password))).toBe(vector.text)
})
