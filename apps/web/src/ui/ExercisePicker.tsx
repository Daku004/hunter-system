import { useMemo, useState } from 'react'
import { MUSCLES, type Exercise, type Muscle } from '@hunter/core/domain/schemas'
import { equipmentLabel, muscleLabel } from '@hunter/core/domain/labels'
import { missingGear, needNames, type Inventory } from '@hunter/core/arsenal/inventory'
import { needsOf } from '@hunter/core/data/equipment'
import { conflicts } from '@hunter/core/training/selection'
import { useData } from './data'
import { ExerciseImage } from './ExerciseImage'

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const searchExercises = (list: Exercise[], q: string, muscle: Muscle | '') =>
  list.filter((e) => (!muscle || e.primary === muscle || (q && e.secondary.includes(muscle))) && plain(`${e.name} ${muscleLabel[e.primary]} ${e.equipment.map((x) => equipmentLabel[x]).join(' ')}`).includes(plain(q.trim())))

const why: Record<string, string> = { evitado: 'En tu lista de evitar', movimiento: 'Movimiento que evitas', limitacion: 'Carga una zona con molestia' }
export function ExercisePicker({ onPick, suggested = [], exclude = [], anyEquipment, inv: given }: { onPick: (e: Exercise) => void; suggested?: Exercise[]; exclude?: string[]; anyEquipment?: boolean; inv?: Inventory }) {
  const { exercises, profile, inv: base, gearMap } = useData(), inv = given ?? base
  const [q, setQ] = useState(''), [m, setM] = useState<Muscle | ''>(''), [all, setAll] = useState(false)
  const list = useMemo(() => searchExercises(exercises, q, m).filter((e) => !exclude.includes(e.id)), [exercises, q, m, exclude])
  const row = (e: Exercise) => {
    const c = profile && !anyEquipment ? conflicts(e, profile, inv) : []
    return (
      <li key={e.id}><button className="flex w-full items-center gap-3 border border-transparent p-1.5 text-left hover:border-edge hover:bg-raise" onClick={() => onPick(e)}>
        <ExerciseImage ex={e} mode="thumb" className="size-14 shrink-0" /><span><span className="block font-medium">{e.name}</span><span className="block text-sm text-dim">{muscleLabel[e.primary]}{` · ${needNames(needsOf(e), gearMap).join(', ') || 'Peso corporal'}`}</span>{c.map((x) => <span key={x} className="block text-sm text-warn">{x === 'equipo' ? `Falta: ${missingGear(e, inv, gearMap).join(', ')}` : why[x]}</span>)}</span>
      </button></li>)
  }
  const safe = anyEquipment || all ? list : list.filter((e) => !profile || !conflicts(e, profile, inv).length)
  const showSug = suggested.length > 0 && !q && !m
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2"><input className="field min-w-48 flex-1" placeholder="Buscar ejercicio" aria-label="Buscar ejercicio" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field w-auto" aria-label="Grupo muscular" value={m} onChange={(e) => setM(e.target.value as Muscle | '')}><option value="">Todos los grupos</option>{MUSCLES.map((x) => <option key={x} value={x}>{muscleLabel[x]}</option>)}</select></div>
      {showSug && <><h3 className="mt-2 mb-1">Alternativas recomendadas</h3><ul className="grid sm:grid-cols-2">{suggested.slice(0, 6).map(row)}</ul><h3 className="mt-4 mb-1">Todo el catálogo</h3></>}
      <ul className="grid sm:grid-cols-2">{safe.map(row)}</ul>
      {!safe.length && <p className="py-4 text-center text-dim">Ningún ejercicio coincide.</p>}
      {!anyEquipment && safe.length < list.length && <button className="btn btn-ghost mt-2 w-full" onClick={() => setAll(true)}>Mostrar {list.length - safe.length} que no encajan con tu perfil o tu gimnasio</button>}
      {!anyEquipment && all && <button className="btn btn-ghost mt-2 w-full" onClick={() => setAll(false)}>Ocultar los que no encajan</button>}
    </div>
  )
}
