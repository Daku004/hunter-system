import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GOALS, JOINTS, MOVEMENT_TAGS, MUSCLES, type Exercise, type Joint, type Profile } from '@hunter/core/domain/schemas'
import { DAY_NAMES, experienceLabel, goalLabel, jointLabel, muscleLabel, tagLabel } from '@hunter/core/domain/labels'
import { changeWeekdays, proposeFresh, saveProfile } from '@/storage/actions'
import { attempt, say } from '@/ui/noticeQueue'
import { displayValue, fromUnit } from '@hunter/core/lib/units'
import { setupGym } from '@/storage/arsenal'
import { GEAR } from '@hunter/core/data/equipment'
import { GearChecklist } from '@/ui/Gear'
import { useData } from '@/ui/data'
import { Chips, Field, Icon, Modal, Panel, Warn } from '@/ui/kit'
import { Receive } from './Transfer'
import { ExercisePicker } from '@/ui/ExercisePicker'

type Draft = Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>
const BLANK: Draft = {
  alias: '', age: 0, unit: 'kg', experience: 'principiante', trainingMonths: 0, structuredBefore: false, goals: [], priorityMuscles: [], trainingDays: [], sessionMinutes: 60,
  equipment: [], limitations: {}, limitationNotes: '', avoidTags: [], avoidExercises: [], preferExercises: [],
}
const PRESETS: [string, string[]][] = [['Gimnasio completo', GEAR.filter((g) => g.category !== 'funcional' && g.id !== 'straps').map((g) => g.id)], ['Mancuernas en casa', ['mancuernas', 'banco-ajustable']], ['Bandas en casa', ['bandas']], ['Solo peso corporal', []]]
const STEPS = ['Identidad', 'Experiencia', 'Objetivos', 'Disponibilidad', 'Límites y gustos']
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x) => b.includes(x))

export function Setup() {
  const { profile, active, map, gym } = useData()
  const nav = useNavigate()
  const [d, setD] = useState<Draft>(profile ?? BLANK)
  const [age, setAge] = useState(profile ? String(profile.age) : '')
  const [height, setHeight] = useState(profile?.heightCm ? String(profile.heightCm) : '')
  const [weight, setWeight] = useState(profile?.bodyWeightKg ? String(displayValue(profile.bodyWeightKg, profile.unit)) : '')
  const [gear, setGear] = useState<string[]>([]), [gymName, setGymName] = useState('Gimnasio principal')
  const [step, setStep] = useState(0)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [picker, setPicker] = useState<'avoidExercises' | 'preferExercises' | null>(null)
  const [after, setAfter] = useState<Draft | null>(null)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')))

  const ageN = num(age), hN = num(height), wN = num(weight), wKg = wN == null ? undefined : fromUnit(wN, d.unit)
  const err = {
    alias: d.alias.trim() ? '' : 'Escribe un nombre o alias.',
    age: ageN != null && Number.isInteger(ageN) && ageN >= 13 && ageN <= 100 ? '' : 'Indica una edad entre 13 y 100 años.',
    height: hN == null || (hN >= 100 && hN <= 250) ? '' : 'Indica la estatura en centímetros, entre 100 y 250.',
    weight: wKg == null || (wKg >= 30 && wKg <= 350) ? '' : 'Revisa el peso y la unidad.',
    goals: d.goals.length ? '' : 'Elige al menos un objetivo.', days: d.trainingDays.length ? (d.trainingDays.length > 6 ? 'Deja al menos un día libre para recuperarte.' : '') : 'Elige al menos un día.',
  }
  const bad = [!!(err.alias || err.age || err.height || err.weight), false, !!err.goals, !!err.days, false]
  const show = (e: string) => (tried ? e : undefined)

  const next = () => {
    if (bad[step]) { setTried(true); return }
    setTried(false)
    if (step < STEPS.length - 1) { setStep(step + 1); scrollTo(0, 0) } else void save()
  }
  const save = async () => {
    const wrong = bad.findIndex(Boolean)
    if (wrong >= 0) { setStep(wrong); setTried(true); return }
    setBusy(true)
    const draft: Draft = { ...d, alias: d.alias.trim(), age: ageN!, heightCm: hN, bodyWeightKg: wKg }
    if (await attempt(async () => { if (!profile) await setupGym(gymName, gear, draft.unit); return saveProfile(draft) })) {
      if (!active) { if (await attempt(proposeFresh)) nav('/propuesta') }
      else setAfter(draft)
    }
    setBusy(false)
  }

  const first = !profile
  return (
    <div className={first ? 'mx-auto max-w-2xl p-4 py-8' : 'rise mx-auto max-w-2xl'}>
      {first ? (
        <header className="mb-6"><p className="font-display text-xl font-bold">HUNTER <span className="text-arc">SYSTEM</span></p><h1 className="mt-4 text-3xl">Configura tu perfil de cazador</h1><p className="mt-2 text-dim">Con estos datos se crea tu primer plan. Todo se guarda solo en este dispositivo.</p></header>
      ) : <h1 className="mb-4 text-2xl">Editar perfil</h1>}
      <ol className="mb-4 grid grid-cols-5 gap-1.5">
        {STEPS.map((s, i) => <li key={s}><button disabled={first && i > step} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined} className={`w-full border-t-3 pt-1 text-left text-sm ${i === step ? 'border-arc text-ink' : i < step ? 'border-[#2f6ea3] text-dim' : 'border-edge text-dim'}`}><span className="max-sm:sr-only">{s}</span></button></li>)}
      </ol>
      {first && step === 0 && <div className="mb-4"><Receive first /></div>}
      <Panel title={STEPS[step]}>
        <div className="space-y-5">
          {step === 0 && <>
            <Field label="Nombre o alias" error={show(err.alias)}><input className="field" value={d.alias} maxLength={40} autoComplete="nickname" onChange={(e) => set('alias', e.target.value)} /></Field>
            <Field label="Edad" hint="Se usa para ajustar la intensidad." error={show(err.age)}><input className="field" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} /></Field>
            <Group label="Unidad de peso"><Chips label="Unidad de peso" options={[{ value: 'kg', label: 'Kilogramos' }, { value: 'lb', label: 'Libras' }] as const} value={[d.unit]} onChange={([v]) => { if (wN != null && v !== d.unit) setWeight(String(displayValue(fromUnit(wN, d.unit), v))); set('unit', v) }} /></Group>
            <p className="text-dim">Lo siguiente es opcional. El peso corporal y el sexo solo sirven para estimar cargas iniciales prudentes; sin ellos las calibrarás en tu primera sesión.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={`Peso corporal (${d.unit})`} error={err.weight || undefined}><input className="field" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
              <Field label="Estatura (cm)" error={err.height || undefined}><input className="field" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
            </div>
            <Group label="Sexo"><Chips label="Sexo" options={[{ value: '', label: 'Prefiero no indicarlo' }, { value: 'hombre', label: 'Hombre' }, { value: 'mujer', label: 'Mujer' }, { value: 'otro', label: 'Otro' }]} value={[d.sex ?? '']} onChange={([v]) => set('sex', (v || undefined) as Draft['sex'])} /></Group>
          </>}
          {step === 1 && <>
            <Group label="¿Cuál es tu nivel?">
              <div className="grid gap-2">{([['principiante', 'Menos de un año, o vuelves tras un parón largo.'], ['intermedio', 'Entrenas con regularidad y dominas los ejercicios básicos.'], ['avanzado', 'Varios años con planes estructurados.']] as const).map(([v, t]) => (
                <button type="button" key={v} className="chip" aria-pressed={d.experience === v} onClick={() => set('experience', v)}><span><b className="font-display">{experienceLabel[v]}</b><span className="block text-dim">{t}</span></span></button>))}</div>
            </Group>
            <Field label="¿Cuánto tiempo llevas entrenando?"><select className="field" value={d.trainingMonths} onChange={(e) => set('trainingMonths', Number(e.target.value))}>{[[0, 'Empiezo ahora'], [3, 'Unos 3 meses'], [6, 'Unos 6 meses'], [12, 'Alrededor de 1 año'], [24, 'Unos 2 años'], [48, 'Unos 4 años'], [84, '7 años o más']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
            <Group label="¿Has seguido antes una rutina estructurada?"><Chips label="Rutina estructurada" options={[{ value: 1, label: 'Sí' }, { value: 0, label: 'No' }]} value={[d.structuredBefore ? 1 : 0]} onChange={([v]) => set('structuredBefore', v === 1)} /></Group>
          </>}
          {step === 2 && <>
            <Group label="Objetivos" hint="El primero que elijas será el principal y define series, repeticiones y descansos." error={show(err.goals)}>
              <Chips multi label="Objetivos" value={d.goals} onChange={(v) => set('goals', v)} options={GOALS.map((g) => ({ value: g, label: <>{goalLabel[g]}{d.goals[0] === g && <span className="tag border-arc text-arc">Principal</span>}</> }))} />
            </Group>
            <Group label="Grupos musculares prioritarios" hint="Opcional, hasta 3. Reciben algo más de trabajo."><Chips multi label="Grupos prioritarios" value={d.priorityMuscles} onChange={(v) => (v.length <= 3 ? set('priorityMuscles', v) : say('Puedes elegir hasta 3 grupos.'))} options={MUSCLES.map((m) => ({ value: m, label: muscleLabel[m] }))} /></Group>
          </>}
          {step === 3 && <>
            <Group label="¿Qué días prefieres entrenar?" hint={d.trainingDays.length ? `${d.trainingDays.length} ${d.trainingDays.length === 1 ? 'día' : 'días'} por semana` : undefined} error={err.days && (tried || d.trainingDays.length > 6) ? err.days : undefined}><Chips multi label="Días" value={d.trainingDays} onChange={(v) => set('trainingDays', [...v].sort((a, b) => a - b))} options={DAY_NAMES.map((n, i) => ({ value: i, label: n }))} /></Group>
            <Group label="Tiempo por sesión"><Chips label="Tiempo por sesión" value={[d.sessionMinutes]} onChange={([v]) => set('sessionMinutes', v)} options={[30, 45, 60, 75, 90].map((n) => ({ value: n, label: `${n} min` }))} /></Group>
            {first ? <>
              <Group label="Equipo disponible" hint="Empieza por una opción y quita o añade lo que corresponda. El plan solo usará lo que marques.">
                <Chips label="Equipo habitual" value={PRESETS.filter(([, e]) => same(e, gear)).map(([n]) => n)} onChange={([v]) => { setGear([...PRESETS.find(([n]) => n === v)![1]]); setGymName(v.includes('completo') ? 'Gimnasio principal' : 'Casa') }} options={PRESETS.map(([n]) => ({ value: n, label: n }))} />
                <div className="mt-3"><GearChecklist value={gear} onChange={setGear} /></div>
              </Group>
              <Field label="Nombre de este gimnasio" hint="Después podrás crear más y configurar pesos e incrementos en el Arsenal."><input className="field" maxLength={60} value={gymName} onChange={(e) => setGymName(e.target.value)} /></Field>
            </> : <Group label="Equipo disponible"><p className="text-dim">Se usa el inventario de «{gym?.name}», con {gym?.items.length} equipos.</p><Link className="btn mt-2" to="/arsenal"><Icon name="dumb" />Abrir el Arsenal</Link></Group>}
          </>}
          {step === 4 && <>
            <Warn tone="arc">Todo es opcional. Si tienes una lesión o síntomas sin valorar, consulta con un profesional sanitario antes de entrenar.</Warn>
            <Group label="Zonas con lesión o molestia" hint="Toca una vez para «molestia leve» y dos para «limitación importante». El plan evitará los ejercicios que más las cargan.">
              <div className="flex flex-wrap gap-2">{JOINTS.map((j) => { const v = d.limitations[j] ?? 0; return <button type="button" key={j} className="chip" aria-pressed={v > 0} style={v === 2 ? { borderColor: 'var(--color-bad)', background: '#3a1622' } : undefined} onClick={() => { const n: Partial<Record<Joint, 1 | 2>> = { ...d.limitations }; if (v === 2) delete n[j]; else n[j] = (v + 1) as 1 | 2; set('limitations', n) }}>{jointLabel[j]}{v > 0 && <span className="text-sm text-dim">{v === 1 ? 'leve' : 'importante'}</span>}</button> })}</div>
            </Group>
            <Field label="Detalles" hint="Solo para ti; no se interpretan automáticamente."><textarea className="field" rows={2} maxLength={2000} value={d.limitationNotes} onChange={(e) => set('limitationNotes', e.target.value)} /></Field>
            <Group label="Movimientos que prefieres evitar"><Chips multi label="Movimientos a evitar" value={d.avoidTags} onChange={(v) => set('avoidTags', v)} options={MOVEMENT_TAGS.map((t) => ({ value: t, label: tagLabel[t] }))} /></Group>
            <ExList label="Ejercicios que quieres evitar" ids={d.avoidExercises} map={map} onAdd={() => setPicker('avoidExercises')} onRemove={(id) => set('avoidExercises', d.avoidExercises.filter((x) => x !== id))} />
            <ExList label="Ejercicios que prefieres" ids={d.preferExercises} map={map} onAdd={() => setPicker('preferExercises')} onRemove={(id) => set('preferExercises', d.preferExercises.filter((x) => x !== id))} />
          </>}
        </div>
      </Panel>
      <div className="mt-4 flex justify-between gap-2">
        {first && step === 0 ? <span /> : <button className="btn" disabled={busy} onClick={() => (step ? setStep(step - 1) : nav(-1))}>{step ? 'Atrás' : 'Cancelar'}</button>}
        <div className="flex gap-2">{!first && step < 4 && <button className="btn" disabled={busy} onClick={save}>Guardar</button>}<button className="btn btn-main" disabled={busy} onClick={next}>{step < 4 ? 'Siguiente' : first ? 'Generar mi plan' : 'Guardar cambios'}</button></div>
      </div>
      <Modal open={!!picker} onClose={() => setPicker(null)} title={picker === 'avoidExercises' ? 'Ejercicio a evitar' : 'Ejercicio preferido'} wide>
        <ExercisePicker anyEquipment exclude={[...d.avoidExercises, ...d.preferExercises]} onPick={(ex) => { set(picker!, [...d[picker!], ex.id]); setPicker(null) }} />
      </Modal>
      <Modal open={!!after} onClose={() => nav('/')} title="Perfil guardado">
        <p className="text-dim">Tu plan actual no ha cambiado. El próximo ciclo ya tendrá en cuenta estos datos. ¿Quieres aplicar algo ahora?</p>
        <div className="mt-4 grid gap-2">
          {after && profile && active && <button className="btn" onClick={async () => { await attempt(() => changeWeekdays(active, after.trainingDays), 'Sesiones pendientes reprogramadas'); nav('/calendario') }}>Mover las sesiones pendientes a mis días</button>}
          <button className="btn" onClick={async () => { if (await attempt(proposeFresh)) nav('/propuesta') }}>Crear una propuesta de plan nueva</button>
          <button className="btn btn-main" onClick={() => nav('/')}>Seguir con mi plan</button>
        </div>
      </Modal>
    </div>
  )
}
const Group = ({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) => <div><p className="font-medium">{label}</p>{hint && <p className="text-sm text-dim">{hint}</p>}<div className="mt-2">{children}</div>{error && <p className="mt-1 text-sm text-bad" role="alert">{error}</p>}</div>
const ExList = ({ label, ids, map, onAdd, onRemove }: { label: string; ids: string[]; map: Map<string, Exercise>; onAdd: () => void; onRemove: (id: string) => void }) => (
  <Group label={label}><div className="flex flex-wrap gap-2">{ids.map((id) => <button type="button" key={id} className="chip" aria-label={`Quitar ${map.get(id)?.name ?? id}`} onClick={() => onRemove(id)}>{map.get(id)?.name ?? id}<Icon name="x" size={16} /></button>)}<button type="button" className="btn" onClick={onAdd}><Icon name="plus" size={18} />Añadir</button></div></Group>
)
