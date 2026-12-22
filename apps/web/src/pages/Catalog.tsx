import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { EQUIPMENT, JOINTS, LOAD_TYPES, MUSCLES, PATTERNS, type Exercise, type Joint, type Muscle } from '@hunter/core/domain/schemas'
import { difficultyLabel, equipmentLabel, jointLabel, muscleLabel, patternLabel, tagLabel } from '@hunter/core/domain/labels'
import { canDo, missingGear, needNames, tagsFor } from '@hunter/core/arsenal/inventory'
import { needsOf } from '@hunter/core/data/equipment'
import { GearSelect } from '@/ui/Gear'
import { alternatives, conflicts } from '@hunter/core/training/selection'
import { deleteCustomExercise, saveCustomExercise } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { imageToDataUrl } from '@/lib/files'
import { uid } from '@/lib/env'
import { useData, useProfile } from '@/ui/data'
import { Chips, Confirm, Empty, Field, Icon, Modal, Page, Panel } from '@/ui/kit'
import { ExerciseImage } from '@/ui/ExerciseImage'
import { searchExercises } from '@/ui/ExercisePicker'

export function Catalog() {
  const { exercises, inv } = useData(), p = useProfile()
  const [q, setQ] = useState(''), [m, setM] = useState<Muscle | ''>(''), [pt, setPt] = useState(''), [eq, setEq] = useState(''), [mine, setMine] = useState(false), [form, setForm] = useState(false)
  const list = useMemo(() => searchExercises(exercises, q, m).filter((e) => (!pt || e.pattern === pt) && (!eq || (eq === 'nada' ? !e.equipment.length : e.equipment.includes(eq as never))) && (!mine || !conflicts(e, p, inv).length)), [exercises, q, m, pt, eq, mine, p, inv])
  return (
    <Page title="Ejercicios" sub={`${list.length} de ${exercises.length}`} action={<button className="btn" onClick={() => setForm(true)}><Icon name="plus" size={18} />Crear ejercicio</button>}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input className="field" placeholder="Buscar" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field" aria-label="Grupo muscular" value={m} onChange={(e) => setM(e.target.value as Muscle | '')}><option value="">Todos los grupos</option>{MUSCLES.map((x) => <option key={x} value={x}>{muscleLabel[x]}</option>)}</select>
        <select className="field" aria-label="Movimiento" value={pt} onChange={(e) => setPt(e.target.value)}><option value="">Todos los movimientos</option>{PATTERNS.map((x) => <option key={x} value={x}>{patternLabel[x]}</option>)}</select>
        <select className="field" aria-label="Equipo" value={eq} onChange={(e) => setEq(e.target.value)}><option value="">Todo el equipo</option><option value="nada">Peso corporal</option>{EQUIPMENT.map((x) => <option key={x} value={x}>{equipmentLabel[x]}</option>)}</select>
      </div>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-[#38b6ff]" checked={mine} onChange={(e) => setMine(e.target.checked)} />Solo los que puedo hacer con mi perfil y mi gimnasio activo</label>
      {!list.length && <Panel><Empty>Ningún ejercicio coincide con estos filtros.</Empty></Panel>}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((e) => <li key={e.id}><Link to={`/ejercicios/${e.id}`} className="block h-full border border-edge bg-panel hover:border-arc"><ExerciseImage ex={e} className="w-full" /><div className="border-t border-edge p-3"><b className="font-display">{e.name}</b><p className="text-sm text-dim">{muscleLabel[e.primary]} · {difficultyLabel[e.difficulty]}{e.custom && ' · Propio'}</p></div></Link></li>)}</ul>
      {form && <ExerciseForm onClose={() => setForm(false)} />}
    </Page>
  )
}

export function ExercisePage() {
  const { id } = useParams(), { map, exercises, inv, gearMap } = useData(), p = useProfile(), nav = useNavigate()
  const [del, setDel] = useState(false), [form, setForm] = useState(false)
  const ex = map.get(id ?? '')
  if (!ex) return <Page title="Ejercicio"><Panel><Empty action={<Link className="btn" to="/ejercicios">Ir al catálogo</Link>}>Este ejercicio ya no existe.</Empty></Panel></Page>
  const row = (k: string, v: string) => <div className="flex justify-between gap-4 border-b border-edge py-2"><dt className="text-dim">{k}</dt><dd className="text-right">{v}</dd></div>
  return (
    <Page title={ex.name} sub={ex.description} action={<button className="btn btn-ghost" onClick={() => nav(-1)}><Icon name="left" />Volver</button>}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel><ExerciseImage ex={ex} mode="motion" className="w-full" />{!ex.photo && !ex.custom && <p className="mt-2 flex flex-wrap gap-4 text-sm text-dim"><span><i className="mr-1.5 inline-block size-3 bg-arc" />Músculo principal</span><span><i className="mr-1.5 inline-block size-3 bg-[#8f6bff]" />Secundarios</span></p>}
          <dl className="mt-3">{row('Principal', muscleLabel[ex.primary])}{row('Secundarios', ex.secondary.map((m) => muscleLabel[m]).join(', ') || 'Ninguno')}{row('Movimiento', patternLabel[ex.pattern])}{row('Equipo', needNames(needsOf(ex), gearMap).join(' + ') || 'Peso corporal')}{row(inv.gymName, canDo(ex, inv) ? 'Se puede hacer' : `Falta: ${missingGear(ex, inv, gearMap).join(', ')}`)}{row('Dificultad', difficultyLabel[ex.difficulty])}{row('Zonas que carga', (Object.keys(ex.stress) as Joint[]).map((j) => `${jointLabel[j]}${ex.stress[j] === 2 ? ' (más)' : ''}`).join(', ') || 'Bajo impacto')}{ex.tags.length > 0 && row('Características', ex.tags.map((t) => tagLabel[t]).join(', '))}</dl></Panel>
        <div className="space-y-4">
          <Panel title="Ejecución"><ol className="list-decimal space-y-2 pl-5">{ex.steps.map((s) => <li key={s}>{s}</li>)}</ol>{!ex.steps.length && <p className="text-dim">Sin indicaciones.</p>}</Panel>
          {ex.mistakes.length > 0 && <Panel title="Errores frecuentes"><ul className="list-disc space-y-2 pl-5">{ex.mistakes.map((s) => <li key={s}>{s}</li>)}</ul></Panel>}
          <Panel title="Alternativas"><ul className="flex flex-wrap gap-2">{alternatives(ex, exercises, p, inv).slice(0, 5).map((a) => <li key={a.id}><Link className="chip" to={`/ejercicios/${a.id}`}>{a.name}</Link></li>)}</ul></Panel>
          <div className="flex flex-wrap gap-2"><Link className="btn" to={`/progreso?ejercicio=${ex.id}`}><Icon name="chart" />Ver mi evolución</Link>{ex.custom && <><button className="btn" onClick={() => setForm(true)}>Editar</button><button className="btn btn-bad" onClick={() => setDel(true)}>Eliminar</button></>}</div>
        </div>
      </div>
      <Confirm open={del} title={`Eliminar ${ex.name}`} body="Solo se puede eliminar si no está en tu plan ni en tu historial." danger action="Eliminar" onNo={() => setDel(false)} onYes={async () => { setDel(false); if (await attempt(async () => { await deleteCustomExercise(ex.id); return true }, 'Ejercicio eliminado')) nav('/ejercicios') }} />
      {form && <ExerciseForm old={ex} onClose={() => setForm(false)} />}
    </Page>
  )
}

const loadLabel: Record<Exercise['loadType'], string> = { barra: 'Barra', mancuerna: 'Mancuernas', maquina: 'Máquina', polea: 'Polea', kettlebell: 'Kettlebell', banda: 'Banda', corporal: 'Peso corporal', asistida: 'Máquina asistida (el peso es ayuda)', cardio: 'Cardio' }
function ExerciseForm({ old, onClose }: { old?: Exercise; onClose: () => void }) {
  const [e, setE] = useState<Exercise>(old ?? { id: uid('x-'), name: '', primary: 'pecho', secondary: [], pattern: 'aislamiento', equipment: [], difficulty: 1, loadType: 'mancuerna', perHand: true, metric: 'reps', unilateral: false, description: '', steps: [], mistakes: [], stress: {}, tags: [], custom: true })
  const [steps, setSteps] = useState(e.steps.join('\n')), [bad, setBad] = useState(e.mistakes.join('\n'))
  const set = (o: Partial<Exercise>) => setE((x) => ({ ...x, ...o }))
  const split = (s: string) => s.split('\n').map((x) => x.trim().slice(0, 500)).filter(Boolean)
  const save = async () => { if (await attempt(async () => { await saveCustomExercise({ ...e, name: e.name.trim(), steps: split(steps), mistakes: split(bad) }); return true }, 'Ejercicio guardado')) onClose() }
  return (
    <Modal open onClose={onClose} title={old ? 'Editar ejercicio' : 'Crear ejercicio'} wide><div className="space-y-4">
      <Field label="Nombre"><input className="field" maxLength={80} value={e.name} onChange={(x) => set({ name: x.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Músculo principal"><select className="field" value={e.primary} onChange={(x) => set({ primary: x.target.value as Muscle, secondary: e.secondary.filter((m) => m !== x.target.value) })}>{MUSCLES.map((m) => <option key={m} value={m}>{muscleLabel[m]}</option>)}</select></Field>
        <Field label="Movimiento"><select className="field" value={e.pattern} onChange={(x) => set({ pattern: x.target.value as Exercise['pattern'] })}>{PATTERNS.map((m) => <option key={m} value={m}>{patternLabel[m]}</option>)}</select></Field>
        <Field label="Tipo de carga"><select className="field" value={e.loadType} onChange={(x) => set({ loadType: x.target.value as Exercise['loadType'], perHand: x.target.value === 'mancuerna', ...(x.target.value === 'cardio' ? { metric: 'segundos' as const } : {}) })}>{LOAD_TYPES.map((m) => <option key={m} value={m}>{loadLabel[m]}</option>)}</select></Field>
        <Field label="Se mide en"><select className="field" value={e.metric} onChange={(x) => set({ metric: x.target.value as Exercise['metric'] })}><option value="reps">Repeticiones</option><option value="segundos">Segundos</option></select></Field>
        <Field label="Dificultad"><select className="field" value={e.difficulty} onChange={(x) => set({ difficulty: Number(x.target.value) as 1 | 2 | 3 })}>{([1, 2, 3] as const).map((n) => <option key={n} value={n}>{difficultyLabel[n]}</option>)}</select></Field>
      </div>
      <div className="flex flex-wrap gap-2">{e.loadType === 'mancuerna' && <button className="chip" aria-pressed={e.perHand} onClick={() => set({ perHand: !e.perHand })}>Una mancuerna en cada mano</button>}<button className="chip" aria-pressed={e.unilateral} onClick={() => set({ unilateral: !e.unilateral })}>Se hace por lados</button></div>
      <div><p className="font-medium">Equipo necesario</p><p className="mb-2 text-sm text-dim">Déjalo vacío si solo usa el peso corporal.</p><GearSelect needs={e.needs ?? needsOf(e)} onChange={(needs) => set({ needs, equipment: tagsFor(needs) })} /></div>
      <div><p className="mb-2 font-medium">Músculos secundarios</p><Chips multi label="Secundarios" value={e.secondary} onChange={(v) => set({ secondary: v })} options={MUSCLES.filter((x) => x !== e.primary).map((x) => ({ value: x, label: muscleLabel[x] }))} /></div>
      <div><p className="font-medium">Zonas que carga</p><p className="mb-2 text-sm text-dim">Permite que el plan lo evite si tienes molestias ahí.</p><Chips multi label="Zonas" value={Object.keys(e.stress) as Joint[]} onChange={(v) => set({ stress: Object.fromEntries(v.map((j) => [j, 2])) })} options={JOINTS.map((x) => ({ value: x, label: jointLabel[x] }))} /></div>
      <Field label="Descripción"><input className="field" maxLength={300} value={e.description} onChange={(x) => set({ description: x.target.value })} /></Field>
      <Field label="Pasos de ejecución" hint="Uno por línea."><textarea className="field" rows={3} value={steps} onChange={(x) => setSteps(x.target.value)} /></Field>
      <Field label="Errores frecuentes" hint="Uno por línea."><textarea className="field" rows={2} value={bad} onChange={(x) => setBad(x.target.value)} /></Field>
      <div><Field label="Imagen de referencia" hint="Usa una foto tuya o con licencia que lo permita. Se guarda en este dispositivo y aparece en el PDF."><input type="file" accept="image/*" className="field" onChange={async (x) => { const f = x.target.files?.[0]; if (f) { const photo = await attempt(() => imageToDataUrl(f)); if (photo) set({ photo }) } }} /></Field>{e.photo && <div className="mt-2 flex items-end gap-2"><img src={e.photo} alt="Vista previa" className="max-h-32" /><button className="btn" onClick={() => set({ photo: undefined })}>Quitar imagen</button></div>}</div>
      <button className="btn btn-main w-full" disabled={!e.name.trim()} onClick={save}>Guardar ejercicio</button></div></Modal>
  )
}
