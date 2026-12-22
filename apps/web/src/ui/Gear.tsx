/** Piezas compartidas del Arsenal: imagen, selección de equipo y aviso de compatibilidad del plan. */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GEAR_CATEGORIES, type Gear, type GymItem, type Program } from '@hunter/core/domain/schemas'
import { gearCategoryLabel } from '@hunter/core/domain/labels'
import { NEEDS } from '@hunter/core/data/equipment'
import { needNames, planGaps } from '@hunter/core/arsenal/inventory'
import { proposeFresh } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { useData } from './data'
import { ExerciseImage } from './ExerciseImage'
import { Icon, Warn } from './kit'

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Dibujos propios para lo que no se entiende mejor con una persona usándolo. Lienzo de 160 × 100. */
const ART: Record<string, string> = {
  mancuernas: 'M50 38h60M42 24v28M50 20v36M110 20v36M118 24v28M50 76h60M42 66v20M50 62v28M110 62v28M118 66v20',
  'barra-olimpica': 'M10 50h140M32 40v20M128 40v20M36 40v20M124 40v20', 'barra-ez': 'M12 50h36l12-12 12 18 8-6 8 6 12-18 12 12h36M36 40v20M124 40v20',
  discos: 'M58 20a30 30 0 1 0 0 60 30 30 0 0 0 0-60zM58 44a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM112 34a20 20 0 1 0 0 40 20 20 0 0 0 0-40zM112 50a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  kettlebells: 'M64 42a26 26 0 1 0 32 0M62 46c-4-34 40-34 36 0M70 44c0-20 20-20 20 0', 'squat-rack': 'M50 90V14M110 90V14M36 90h28M96 90h28M50 34h10v-6M110 34h-10v-6M50 82h60',
  'power-rack': 'M40 90V14h64v76M58 78V8h64v70M40 14l18-6M104 14l18-6M40 90l18-12M104 90l18-12M40 56h64', 'banco-plano': 'M24 46h112v10H24zM42 56v32M118 56v32M32 88h20M108 88h20',
  'banco-inclinado': 'M46 60 88 16l10 9-40 44zM60 66h56v10H60zM72 76v14M108 76v14M62 90h54', 'banco-ajustable': 'M34 58 78 22l7 9-40 36zM60 60h62v10H60zM74 70v20M112 70v20M62 90h62M52 64a30 30 0 0 0 12 20',
  'cuerda-triceps': 'M80 10v16M80 26c-6 16-26 24-28 52M80 26c6 16 26 24 28 52M46 78h12v8H46zM102 78h12v8h-12z', 'barra-recta': 'M80 16v24M72 40h16M22 48h116M22 42v12M138 42v12', 'agarre-v': 'M80 12v18M80 30 50 74M80 30l30 44M40 70l20 10M100 80l20-10',
  'agarre-individual': 'M80 10v16M80 26 52 72M80 26l28 46M48 72h64v10H48z', tobillera: 'M44 40c0-16 72-16 72 0v24c0 16-72 16-72 0zM44 40c0 14 72 14 72 0M80 74v14M74 88h12',
  bandas: 'M30 50c0-34 100-34 100 0s-100 34-100 0zM42 50c0-22 76-22 76 0s-76 22-76 0z', straps: 'M36 30h70a18 18 0 0 1 0 36H52M36 30v12h68M52 60v12', cajon: 'M36 40 84 26l42 14-48 16zM36 40v36l42 16V56M126 40v36L78 92',
  trx: 'M80 8v16M80 24 56 70M80 24l24 46M46 70h20v10H46zM94 70h20v10H94z', 'balon-medicinal': 'M80 18a32 32 0 1 0 0 64 32 32 0 0 0 0-64zM50 40c20 12 40 12 60 0M50 62c20-12 40-12 60 0',
  'cuerdas-batalla': 'M16 40c16-26 30 26 46 0s30 26 46 0 26 12 36 6M16 66c16-26 30 26 46 0s30 26 46 0 26 12 36 6', 'rueda-abdominal': 'M80 22a28 28 0 1 0 0 56 28 28 0 0 0 0-56zM28 50h104M28 45v10M132 45v10M80 40a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', trineo: 'M26 82h92l14-10M46 82V20M94 82V20M46 40h48M66 82V54h12v28',
}
/** Lo que se reconoce mejor con la persona usándolo reutiliza las ilustraciones de técnica. */
const DEMO: Record<string, string> = { 'cable-crossover': 'cruce-poleas', 'adjustable-cable': 'press-pallof', 'high-pulley': 'face-pull', 'low-pulley': 'curl-polea', 'triceps-station': 'extension-polea', 'smith-machine': 'sentadilla-smith', 'estacion-dominadas': 'dominadas', 'lat-pulldown': 'jalon-pecho' }
const demoOf = (id: string) => DEMO[id] ?? Object.keys(NEEDS).find((e) => NEEDS[e].length === 1 && NEEDS[e][0].length === 1 && NEEDS[e][0][0] === id)

export function GearImage({ g, className = '' }: { g: Pick<GymItem, 'name' | 'photo' | 'worksAs'> & { id: string; catalogId?: string }; className?: string }) {
  const { map } = useData(), id = g.catalogId ?? g.id
  const key = [id, g.worksAs].find((x): x is string => !!x && (!!ART[x] || !!demoOf(x)))
  if (g.photo) return <img src={g.photo} alt={`Foto de ${g.name}`} className={`bg-panel object-contain ${className}`} />
  if (key && ART[key]) return <svg viewBox="0 0 160 100" role="img" aria-label={`Dibujo de ${g.name}`} className={`bg-panel text-arc ${className}`}><path d={ART[key]} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  if (key) return <ExerciseImage ex={map.get(demoOf(key)!)} mode="thumb" className={className} />
  return <span role="img" aria-label="Sin imagen de referencia" className={`grid place-items-center bg-panel text-dim ${className}`}><Icon name="dumb" size={36} /></span>
}

/** Lista por categorías con casillas; se usa al configurar el primer gimnasio. */
export function GearChecklist({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { gearMap } = useData(), all = [...gearMap.values()]
  return <div className="divide-y divide-edge border-y border-edge">{GEAR_CATEGORIES.map((c) => {
    const list = all.filter((g) => g.category === c), on = list.filter((g) => value.includes(g.id)).length
    return (
      <details key={c}><summary className="flex min-h-12 items-center justify-between gap-2"><span className="font-medium">{gearCategoryLabel[c]}</span><span className="num text-sm text-dim">{on} de {list.length}</span></summary>
        <div className="flex flex-wrap gap-2 pb-3">
          <button type="button" className="btn" onClick={() => onChange(on === list.length ? value.filter((v) => !list.some((g) => g.id === v)) : [...new Set([...value, ...list.map((g) => g.id)])])}>{on === list.length ? 'Quitar todo' : 'Marcar todo'}</button>
          {list.map((g) => <button type="button" key={g.id} className="chip" aria-pressed={value.includes(g.id)} onClick={() => onChange(value.includes(g.id) ? value.filter((v) => v !== g.id) : [...value, g.id])}>{g.name}</button>)}
        </div></details>)
  })}</div>
}
export function GearOptions({ list }: { list: Gear[] }) {
  return <>{GEAR_CATEGORIES.map((c) => { const l = list.filter((g) => g.category === c); return l.length > 0 && <optgroup key={c} label={gearCategoryLabel[c]}>{l.map((g) => <option key={g.id} value={g.id}>{g.name}{g.alias && ` (${g.alias})`}</option>)}</optgroup> })}</>
}
/** Requisitos de un ejercicio propio. Cada etiqueta es imprescindible. */
export function GearSelect({ needs, onChange }: { needs: string[][]; onChange: (n: string[][]) => void }) {
  const { gearMap } = useData(), names = needNames(needs, gearMap)
  return (
    <div className="space-y-2">
      {needs.length > 0 && <div className="flex flex-wrap gap-2">{needs.map((g, i) => <button type="button" key={g.join()} className="chip" aria-label={`Quitar ${names[i]}`} onClick={() => onChange(needs.filter((_, k) => k !== i))}>{names[i]}<Icon name="x" size={16} /></button>)}</div>}
      <select className="field" aria-label="Añadir equipo necesario" value="" onChange={(e) => { if (e.target.value) onChange([...needs, [e.target.value]]) }}><option value="">Añadir equipo…</option><GearOptions list={[...gearMap.values()].filter((g) => !needs.some((n) => n.length === 1 && n[0] === g.id))} /></select>
    </div>
  )
}

/** Avisa si el plan no encaja con el gimnasio activo y ofrece regenerarlo. Nunca cambia el plan por su cuenta. */
export function GymFit({ program, here }: { program: Program; here?: boolean }) {
  const { map, inv, gym } = useData(), nav = useNavigate(), [busy, setBusy] = useState(false)
  const gaps = planGaps(program, map, inv), moved = !!program.gymId && !!gym && program.gymId !== gym.id
  if (!gaps.length && !moved) return null
  let text: ReactNode
  if (gaps.length) text = <><b>{gaps.length === 1 ? 'Un ejercicio del plan no se puede' : `${gaps.length} ejercicios del plan no se pueden`} hacer en «{inv.gymName}»:</b> {gaps.slice(0, 4).map((e) => e.name).join(', ')}{gaps.length > 4 ? ` y ${gaps.length - 4} más` : ''}.</>
  else text = <>Este plan se creó para «{program.gymName}» y ahora entrenas en «{inv.gymName}». Todos los ejercicios se pueden hacer aquí; en máquinas y poleas tendrás que ajustar el peso.</>
  return (
    <Warn tone={gaps.length ? 'warn' : 'arc'}>{text}
      <div className="mt-2 flex flex-wrap gap-2">
        {gaps.length > 0 && <button className="btn" disabled={busy} onClick={async () => { setBusy(true); if (await attempt(proposeFresh, 'Propuesta adaptada a tu gimnasio activo')) nav('/propuesta'); setBusy(false) }}>Generar plan para este gimnasio</button>}
        {!here && <Link className="btn btn-ghost" to="/arsenal">Abrir el Arsenal</Link>}
      </div>
    </Warn>
  )
}
