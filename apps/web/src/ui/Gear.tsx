/** Piezas compartidas del Arsenal: imagen, selección de equipo y aviso de compatibilidad del plan. */
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GEAR_CATEGORIES, type Gear, type GymItem, type Program } from '@hunter/core/domain/schemas'
import { gearCategoryLabel } from '@hunter/core/domain/labels'
import { gearArt } from '@hunter/core/illustrations/gear'
import { needNames, planGaps } from '@hunter/core/arsenal/inventory'
import { proposeFresh } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { useData } from './data'
import { ExerciseImage } from './ExerciseImage'
import { Icon, Warn } from './kit'

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function GearImage({ g, className = '' }: { g: Pick<GymItem, 'name' | 'photo' | 'worksAs'> & { id: string; catalogId?: string }; className?: string }) {
  const { map } = useData(), art = gearArt(g.catalogId ?? g.id, g.worksAs)
  if (g.photo) return <img src={g.photo} alt={`Foto de ${g.name}`} className={`bg-panel object-contain ${className}`} />
  if (art?.path) return <svg viewBox="0 0 160 100" role="img" aria-label={`Dibujo de ${g.name}`} className={`bg-panel text-arc ${className}`}><path d={art.path} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  if (art?.exerciseId) return <ExerciseImage ex={map.get(art.exerciseId)} mode="thumb" className={className} />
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
