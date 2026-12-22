/** ARSENAL DEL CAZADOR: gimnasios, inventario y catálogo de equipamiento. */
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GEAR_CATEGORIES, GEAR_STATUS, MUSCLES, PATTERNS, RESISTANCES, TEMP_STATUS, type Gear, type GearCategory, type GymItem, type TempStatus } from '@hunter/core/domain/schemas'
import { gearCategoryLabel, gearStatusLabel, muscleLabel, patternLabel, resistanceLabel } from '@hunter/core/domain/labels'
import { exercisesWith } from '@hunter/core/arsenal/inventory'
import { GEAR } from '@hunter/core/data/equipment'
import { activateGym, addToGym, createGym, deleteCustomGear, deleteGym, duplicateGym, duplicateItem, removeItemFromGym, renameGym, saveCustomGear, saveItem, setTemp } from '@/storage/arsenal'
import { proposeFresh } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { imageToDataUrl } from '@/lib/files'
import { fmtWeight, fromUnit, toUnit } from '@hunter/core/lib/units'
import { uid } from '@/lib/env'
import { useData, useProfile } from '@/ui/data'
import { Chips, Confirm, Empty, Field, Icon, Modal, Page, Panel, Stat, Warn } from '@/ui/kit'
import { GearImage, GearOptions, GymFit, plain } from '@/ui/Gear'

const statusTone = { disponible: 'text-good', ocupada: 'text-warn', 'fuera-servicio': 'text-bad', 'no-disponible': 'text-warn' }
export function configText(i: Pick<GymItem, 'resistance' | 'unit' | 'minKg' | 'maxKg' | 'stepKg'>) {
  if (i.resistance === 'ninguna') return 'Sin carga medible'
  if (i.resistance === 'banda') return resistanceLabel.banda
  const w = (k: number) => fmtWeight(k, i.unit), range = i.minKg != null && i.maxKg != null ? `de ${w(i.minKg)} a ${w(i.maxKg)}` : i.maxKg != null ? `hasta ${w(i.maxKg)}` : i.minKg != null ? `desde ${w(i.minKg)}` : ''
  return [resistanceLabel[i.resistance], i.stepKg ? `saltos de ${w(i.stepKg)}` : '', range].filter(Boolean).join(' · ')
}
type Panel_ = { k: 'add' } | { k: 'custom'; old?: Gear } | { k: 'item'; id: string } | { k: 'gym'; mode: 'new' | 'rename' } | { k: 'del' } | null

export function Arsenal() {
  const d = useData(), nav = useNavigate(), { gyms, gym, temp, active } = d
  const [q, setQ] = useState(''), [cat, setCat] = useState<GearCategory | ''>(''), [st, setSt] = useState(''), [panel, setPanel] = useState<Panel_>(null), [busy, setBusy] = useState(false)
  if (!gym) return <Page title="Arsenal del cazador"><Panel><Empty action={<button className="btn btn-main" onClick={() => setPanel({ k: 'gym', mode: 'new' })}>Crear gimnasio</button>}>Aún no tienes ningún gimnasio.</Empty></Panel>{panel?.k === 'gym' && <GymForm mode="new" onClose={() => setPanel(null)} />}</Page>
  const tempOf = (id: string) => temp.find((t) => t.id === id && t.until > Date.now())?.status
  const state = (i: GymItem) => (i.status === 'disponible' ? tempOf(i.id) ?? 'disponible' : i.status)
  const list = gym.items.filter((i) => (!cat || i.category === cat) && (!st || state(i) === st) && plain(`${i.name} ${d.gearMap.get(i.catalogId)?.alias ?? ''} ${i.kind} ${i.muscles.map((m) => muscleLabel[m]).join(' ')}`).includes(plain(q.trim())))
  const ok = gym.items.filter((i) => state(i) === 'disponible').length, item = panel?.k === 'item' ? gym.items.find((i) => i.id === panel.id) : undefined
  return (
    <Page title="Arsenal del cazador" sub="El plan solo usa el equipo disponible en tu gimnasio activo." action={<button className="btn btn-main" onClick={() => setPanel({ k: 'add' })}><Icon name="plus" size={18} />Añadir equipo</button>}>
      <Panel hot title="Gimnasio activo">
        <Chips label="Gimnasio activo" value={[gym.id]} onChange={([id]) => id !== gym.id && attempt(() => activateGym(id), `Ahora entrenas en ${gyms.find((g) => g.id === id)?.name}`)} options={gyms.map((g) => ({ value: g.id, label: <>{g.name}<span className="num text-sm text-dim">{g.items.length}</span></> }))} />
        <div className="mt-3 flex flex-wrap gap-2"><button className="btn" onClick={() => setPanel({ k: 'gym', mode: 'new' })}><Icon name="plus" size={18} />Nuevo gimnasio</button><button className="btn btn-ghost" onClick={() => setPanel({ k: 'gym', mode: 'rename' })}><Icon name="edit" size={18} />Renombrar</button><button className="btn btn-ghost" onClick={() => attempt(() => duplicateGym(gym.id), 'Gimnasio duplicado')}><Icon name="copy" size={18} />Duplicar</button><button className="btn btn-ghost" disabled={gyms.length === 1} onClick={() => setPanel({ k: 'del' })}><Icon name="trash" size={18} />Eliminar</button></div>
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-edge pt-4 sm:grid-cols-4"><Stat label="Equipos registrados" value={gym.items.length} /><Stat label="Máquinas" value={gym.items.filter((i) => i.category === 'maquinas' || i.category === 'poleas').length} /><Stat label="Categorías" value={`${new Set(gym.items.map((i) => i.category)).size} de ${GEAR_CATEGORIES.length}`} /><Stat label="Disponibles ahora" value={ok} sub={ok < gym.items.length ? `${gym.items.length - ok} sin poder usarse` : undefined} /></dl>
      </Panel>
      {active && <GymFit program={active} here />}
      {gym.items.length > 0 && <div className="grid gap-2 sm:grid-cols-3">
        <input className="field" placeholder="Buscar equipo" aria-label="Buscar equipo" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field" aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value as GearCategory | '')}><option value="">Todas las categorías</option>{GEAR_CATEGORIES.map((c) => <option key={c} value={c}>{gearCategoryLabel[c]}</option>)}</select>
        <select className="field" aria-label="Estado" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Cualquier estado</option>{(['disponible', ...TEMP_STATUS] as const).map((s) => <option key={s} value={s}>{gearStatusLabel[s]}</option>)}</select></div>}
      {!gym.items.length && <Panel><Empty action={<button className="btn btn-main" onClick={() => setPanel({ k: 'add' })}>Añadir desde el catálogo</button>}>Este gimnasio está vacío. Mientras no añadas equipo, el plan solo usará ejercicios con el peso corporal.</Empty></Panel>}
      {gym.items.length > 0 && !list.length && <Panel><Empty>Ningún equipo coincide con estos filtros.</Empty></Panel>}
      {GEAR_CATEGORIES.map((c) => { const l = list.filter((i) => i.category === c); return l.length > 0 && (
        <section key={c}><h2 className="mb-2 flex items-baseline gap-2 text-xl">{gearCategoryLabel[c]}<span className="num text-base text-dim">{l.length}</span></h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{l.map((i) => <li key={i.id}><button className="flex h-full w-full items-center gap-3 border border-edge bg-panel p-2 text-left hover:border-arc" onClick={() => setPanel({ k: 'item', id: i.id })}><GearImage g={i} className="size-20 shrink-0" /><span className="min-w-0"><b className="block font-medium">{i.name}</b><span className="block text-sm text-dim">{configText(i)}</span><span className={`block text-sm ${statusTone[state(i)]}`}>{gearStatusLabel[state(i)]}{i.status === 'disponible' && tempOf(i.id) ? ' (hoy)' : ''}</span></span></button></li>)}</ul></section>) })}
      <Panel title="Usar este inventario en el plan"><p className="text-dim">{d.active ? 'Si has cambiado el equipo, puedes pedir una propuesta nueva. Tu plan actual sigue igual hasta que la apruebes.' : 'Genera una propuesta con el equipo de este gimnasio.'}</p><button className="btn mt-3" disabled={busy} onClick={async () => { setBusy(true); if (await attempt(proposeFresh)) nav('/propuesta'); setBusy(false) }}>Generar propuesta con «{gym.name}»</button></Panel>

      {panel?.k === 'add' && <AddGear gymId={gym.id} onClose={() => setPanel(null)} onCustom={(old) => setPanel({ k: 'custom', old })} />}
      {panel?.k === 'custom' && <GearForm title={panel.old ? 'Editar en el catálogo' : 'Equipo personalizado'} start={panel.old ?? blank()} catalog onClose={() => setPanel(null)} onSave={async (g) => { await saveCustomGear(g as Gear); if (!panel.old) await addToGym(gym.id, [g.id]) }} />}
      {item && <ItemSheet key={item.id} gymId={gym.id} item={item} temp={tempOf(item.id)} onClose={() => setPanel(null)} />}
      {panel?.k === 'gym' && <GymForm mode={panel.mode} onClose={() => setPanel(null)} />}
      <Confirm open={panel?.k === 'del'} title={`Eliminar «${gym.name}»`} body={`Se borra su inventario de ${gym.items.length} equipos. Tus planes y entrenamientos anteriores conservan el nombre del gimnasio y del equipo usado.`} action="Eliminar" danger onNo={() => setPanel(null)} onYes={async () => { await attempt(() => deleteGym(gym.id), 'Gimnasio eliminado'); setPanel(null) }} />
    </Page>
  )
}

function GymForm({ mode, onClose }: { mode: 'new' | 'rename'; onClose: () => void }) {
  const { gym } = useData(), [name, setName] = useState(mode === 'rename' ? gym?.name ?? '' : '')
  const save = async () => { if (await attempt(async () => { if (mode === 'new') await createGym(name); else await renameGym(gym!.id, name); return true }, mode === 'new' ? 'Gimnasio creado y activo' : 'Nombre actualizado')) onClose() }
  return <Modal open onClose={onClose} title={mode === 'new' ? 'Nuevo gimnasio' : 'Renombrar gimnasio'}><form onSubmit={(e) => { e.preventDefault(); void save() }}><Field label="Nombre" hint={mode === 'new' ? 'Empieza vacío y pasa a ser el activo. Los demás se conservan.' : undefined}><input autoFocus className="field" maxLength={60} placeholder="Gimnasio alternativo, casa…" value={name} onChange={(e) => setName(e.target.value)} /></Field><button className="btn btn-main mt-4 w-full" disabled={!name.trim()}>Guardar</button></form></Modal>
}

function AddGear({ gymId, onClose, onCustom }: { gymId: string; onClose: () => void; onCustom: (old?: Gear) => void }) {
  const { gearMap, gym } = useData(), [q, setQ] = useState(''), [cat, setCat] = useState<GearCategory | ''>(''), [sel, setSel] = useState<string[]>([])
  const own = useMemo(() => { const c = new Map<string, number>(); gym?.items.forEach((i) => c.set(i.catalogId, (c.get(i.catalogId) ?? 0) + 1)); return c }, [gym])
  const list = [...gearMap.values()].filter((g) => (!cat || g.category === cat) && plain(`${g.name} ${g.alias} ${g.kind} ${g.muscles.map((m) => muscleLabel[m]).join(' ')}`).includes(plain(q.trim())))
  const flip = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  return (
    <Modal open onClose={onClose} title="Catálogo de equipamiento" wide>
      <div className="flex flex-wrap gap-2"><input className="field min-w-48 flex-1" placeholder="Buscar por nombre en español o inglés" aria-label="Buscar en el catálogo" value={q} onChange={(e) => setQ(e.target.value)} /><select className="field w-auto" aria-label="Categoría del catálogo" value={cat} onChange={(e) => setCat(e.target.value as GearCategory | '')}><option value="">Todas</option>{GEAR_CATEGORIES.map((c) => <option key={c} value={c}>{gearCategoryLabel[c]}</option>)}</select></div>
      {GEAR_CATEGORIES.map((c) => { const l = list.filter((g) => g.category === c); return l.length > 0 && <section key={c} className="mt-4"><h3 className="mb-1">{gearCategoryLabel[c]}</h3><ul className="grid gap-1 sm:grid-cols-2">{l.map((g) => <li key={g.id} className="flex items-center"><button aria-pressed={sel.includes(g.id)} className="chip w-full" onClick={() => flip(g.id)}><GearImage g={g} className="size-14 shrink-0" /><span className="min-w-0 flex-1"><span className="block font-medium">{g.name}</span><span className="block text-sm text-dim">{g.custom ? 'Propio' : g.alias}{own.has(g.id) ? ` · ya tienes ${own.get(g.id)}` : ''}</span></span>{sel.includes(g.id) && <Icon name="check" className="text-arc" />}</button>{g.custom && <><button className="btn btn-ghost px-2" aria-label={`Editar ${g.name}`} onClick={() => onCustom(g)}><Icon name="edit" size={18} /></button><button className="btn btn-ghost px-2" aria-label={`Quitar ${g.name} del catálogo`} onClick={() => attempt(async () => { await deleteCustomGear(g.id); setSel(sel.filter((x) => x !== g.id)) }, 'Quitado del catálogo')}><Icon name="trash" size={18} /></button></>}</li>)}</ul></section> })}
      {!list.length && <p className="py-6 text-center text-dim">No está en el catálogo. Puedes crearlo como equipo personalizado.</p>}
      <div className="sticky -bottom-4 -mx-4 -mb-4 mt-4 flex flex-wrap gap-2 border-t border-edge bg-[#0d1426] p-4"><button className="btn flex-1" onClick={() => onCustom()}>Crear propio</button><button className="btn btn-main flex-1" disabled={!sel.length} onClick={async () => { if (await attempt(async () => { await addToGym(gymId, sel); return true }, sel.length === 1 ? 'Equipo añadido' : `${sel.length} equipos añadidos`)) onClose() }}>{sel.length ? `Añadir ${sel.length}` : 'Elige equipo'}</button></div>
    </Modal>
  )
}

const blank = (): Gear => ({ id: uid('eq-'), name: '', alias: '', category: 'maquinas', kind: 'Personalizado', muscles: [], patterns: [], resistance: 'placas', unit: 'kg', minKg: null, maxKg: null, stepKg: null, custom: true })
/** Formulario común para una ficha del catálogo propio o un equipo del inventario. */
function GearForm<T extends Gear | GymItem>({ title, start, catalog, onSave, onClose, children }: { title: string; start: T; catalog?: boolean; onSave: (g: T) => Promise<unknown>; onClose: () => void; children?: React.ReactNode }) {
  const p = useProfile(), fresh = catalog && !start.name
  const [g, setG] = useState<T>(fresh ? { ...start, unit: p.unit } : start)
  const show = (k: number | null) => (k == null ? '' : String(Math.round(toUnit(k, start.unit) * 100) / 100).replace('.', ','))
  const [n, setN] = useState({ min: show(start.minKg), max: show(start.maxKg), step: show(start.stepKg) }), [err, setErr] = useState('')
  const set = (o: Partial<GymItem & Gear>) => setG((x) => ({ ...x, ...o })), measured = g.resistance !== 'ninguna' && g.resistance !== 'banda'
  // Lo escrito es lo que marca el equipo: al cambiar de unidad, el número se mantiene.
  const read = (s: string) => { if (!s.trim()) return null; const v = Number(s.replace(',', '.')); return Number.isFinite(v) && v >= 0 ? fromUnit(v, g.unit) : NaN }
  const save = async () => {
    const minKg = read(n.min), maxKg = read(n.max), stepKg = read(n.step)
    if ([minKg, maxKg].some((v) => v != null && !(v <= 1000)) || (stepKg != null && !(stepKg > 0 && stepKg <= 100))) return setErr('Revisa los pesos: usa números positivos, con un incremento mayor que 0.')
    if (minKg != null && maxKg != null && minKg > maxKg) return setErr('El mínimo no puede superar al máximo.')
    if (await attempt(async () => { await onSave({ ...g, minKg: measured ? minKg : null, maxKg: measured ? maxKg : null, stepKg: measured ? stepKg : null }); return true }, 'Equipo guardado')) onClose()
  }
  const inp = (k: keyof typeof n, label: string) => <Field label={`${label} (${g.unit})`}><input className="field num" inputMode="decimal" placeholder="Sin indicar" value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} /></Field>
  const custom = catalog || !!('catalogId' in g && !GEAR.some((x) => x.id === g.catalogId))
  return (
    <Modal open onClose={onClose} title={title} wide><div className="space-y-4">
      {children}
      <Field label="Nombre"><input className="field" maxLength={80} value={g.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      {measured && <section><h3>Carga</h3><p className="mb-2 text-sm text-dim">Anota lo que marca el propio equipo. Los kilos de una máquina no equivalen a los de otra. {g.resistance === 'discos' && 'En máquinas de discos cuenta los discos que añades.'}</p>
        <Chips label="Unidad del equipo" value={[g.unit]} onChange={([unit]) => set({ unit })} options={[{ value: 'kg', label: 'Kilogramos' }, { value: 'lb', label: 'Libras' }] as const} /><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{inp('min', 'Mínimo')}{inp('max', 'Máximo')}{inp('step', 'Incremento')}</div></section>}
      {'status' in g && <div><p className="mb-2 font-medium">Estado en el inventario</p><Chips label="Estado en el inventario" value={[g.status]} onChange={([status]) => set({ status })} options={GEAR_STATUS.map((s) => ({ value: s, label: gearStatusLabel[s] }))} /></div>}
      {'notes' in g && <Field label="Observaciones"><textarea className="field" rows={2} maxLength={2000} placeholder="Ajuste del asiento, ubicación…" value={g.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>}
      {custom && <Field label="Funciona como" hint="Si equivale a un equipo del catálogo, el plan podrá usarlo para los mismos ejercicios. Si no, crea un ejercicio propio que lo necesite."><select className="field" value={g.worksAs ?? ''} onChange={(e) => { const b = GEAR.find((x) => x.id === e.target.value); set(b ? { worksAs: b.id, category: b.category, resistance: b.resistance, muscles: b.muscles, patterns: b.patterns } : { worksAs: undefined }) }}><option value="">Ninguno del catálogo</option><GearOptions list={GEAR} /></select></Field>}
      <details open={fresh}><summary className="min-h-11 font-medium">Categoría, resistencia, músculos e imagen</summary><div className="space-y-4 pt-2">
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Categoría"><select className="field" value={g.category} onChange={(e) => set({ category: e.target.value as GearCategory })}>{GEAR_CATEGORIES.map((c) => <option key={c} value={c}>{gearCategoryLabel[c]}</option>)}</select></Field><Field label="Tipo de resistencia"><select className="field" value={g.resistance} onChange={(e) => set({ resistance: e.target.value as Gear['resistance'] })}>{RESISTANCES.map((r) => <option key={r} value={r}>{resistanceLabel[r]}</option>)}</select></Field><Field label="Tipo"><input className="field" maxLength={60} value={g.kind} onChange={(e) => set({ kind: e.target.value })} /></Field></div>
        <div><p className="mb-2 font-medium">Grupos musculares</p><Chips multi label="Grupos musculares" value={g.muscles} onChange={(muscles) => set({ muscles })} options={MUSCLES.map((m) => ({ value: m, label: muscleLabel[m] }))} /></div>
        <div><p className="mb-2 font-medium">Patrones de movimiento</p><Chips multi label="Patrones" value={g.patterns} onChange={(patterns) => set({ patterns })} options={PATTERNS.map((m) => ({ value: m, label: patternLabel[m] }))} /></div>
        <Field label="Foto de tu equipo" hint="Opcional. Se guarda solo en este dispositivo."><input type="file" accept="image/*" className="field" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const photo = await attempt(() => imageToDataUrl(f)); if (photo) set({ photo }) } }} /></Field>
        {g.photo && <div className="flex items-end gap-2"><img src={g.photo} alt="Vista previa" className="max-h-32" /><button className="btn" onClick={() => set({ photo: undefined })}>Quitar foto</button></div>}
      </div></details>
      {err && <p role="alert" className="text-bad">{err}</p>}
      <button className="btn btn-main w-full" disabled={!g.name.trim()} onClick={save}>Guardar</button>
    </div></Modal>
  )
}

function ItemSheet({ gymId, item, temp, onClose }: { gymId: string; item: GymItem; temp?: TempStatus['status']; onClose: () => void }) {
  const { exercises, gearMap } = useData(), [del, setDel] = useState(false)
  const uses = exercisesWith({ id: item.catalogId, worksAs: item.worksAs }, exercises), base = gearMap.get(item.catalogId)
  if (del) return <Confirm open title={`Eliminar ${item.name}`} body="Desaparece de este gimnasio. Tus entrenamientos anteriores conservan el equipo que usaste." action="Eliminar" danger onNo={() => setDel(false)} onYes={async () => { await attempt(() => removeItemFromGym(gymId, item.id), 'Equipo eliminado'); onClose() }} />
  return (
    <GearForm title={item.name} start={item} onClose={onClose} onSave={(g) => saveItem(gymId, g)}>
      <div className="flex gap-4"><GearImage g={item} className="size-28 shrink-0" /><div className="min-w-0"><p>{gearCategoryLabel[item.category]}{base?.alias && <span className="text-dim"> · {base.alias}</span>}</p><p className="text-dim">{configText(item)}</p><div className="mt-2 flex flex-wrap gap-2"><button className="btn" onClick={async () => { await attempt(() => duplicateItem(gymId, item.id), 'Equipo duplicado'); onClose() }}><Icon name="copy" size={18} />Duplicar</button><button className="btn btn-bad" onClick={() => setDel(true)}><Icon name="trash" size={18} />Eliminar</button></div></div></div>
      {item.status === 'disponible' && <div><p className="font-medium">Solo por hoy</p><p className="mb-2 text-sm text-dim">Caduca solo y no cambia el inventario. Se aplica al momento.</p><Chips label="Estado temporal" value={temp ? [temp] : []} onChange={([s]) => attempt(() => setTemp([item.id], s === temp ? null : s))} options={TEMP_STATUS.map((s) => ({ value: s, label: gearStatusLabel[s] }))} /></div>}
      <details><summary className="min-h-11 font-medium">Ejercicios con este equipo ({uses.length})</summary>{uses.length ? <ul className="flex flex-wrap gap-2 pb-2">{uses.map((e) => <li key={e.id}><Link className="chip" to={`/ejercicios/${e.id}`}>{e.name}</Link></li>)}</ul> : <Warn tone="arc">Ningún ejercicio lo usa todavía. Crea uno propio en Ejercicios y elige este equipo como necesario.</Warn>}</details>
    </GearForm>
  )
}
