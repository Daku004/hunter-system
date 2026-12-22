import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { PlanDay, PlanItem, Program, WeekPhase } from '@hunter/core/domain/schemas'
import { muscleLabel, weightSourceLabel } from '@hunter/core/domain/labels'
import { loadSpec, missingGear } from '@hunter/core/arsenal/inventory'
import { needsWeight } from '@hunter/core/lib/units'
import { dayMinutes } from '@hunter/core/training/generator'
import { fmtLoad, fmtReps, fmtRest, resolveItem } from '@hunter/core/training/load'
import { useData, useProfile } from './data'
import { Icon, Panel } from './kit'
import { ExerciseImage } from './ExerciseImage'
import { AddExercise, ItemEditor } from './ItemEditor'

export function DayCard({ program, day, phase, editable }: { program: Program; day: PlanDay; phase?: WeekPhase; editable?: boolean }) {
  const { map, invOf, inv: here, gearMap } = useData(), inv = invOf(program), p = useProfile()
  const [edit, setEdit] = useState<PlanItem | null>(null)
  const n = program.days.findIndex((d) => d.id === day.id) + 1
  const live = edit && day.items.find((i) => i.id === edit.id)
  return (
    <Panel>
      <h3 className="text-lg">Día {n}: {day.name}</h3>
      <p className="mb-3 text-dim">{day.focus.map((m) => muscleLabel[m]).join(', ')} · unos {dayMinutes(day, map)} min</p>
      <ul className="divide-y divide-edge border-y border-edge">
        {day.items.map((i) => {
          const ex = map.get(i.exerciseId), r = resolveItem(i, phase ?? { week: 1, phase: 'progresion', rir: 2, setDelta: 0, loadFactor: 1, description: '' }, ex, p.unit, inv), u = ex ? loadSpec(ex, p.unit, inv).unit : p.unit, miss = editable && ex ? missingGear(ex, here, gearMap) : []
          return (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <Link to={`/ejercicios/${i.exerciseId}`} aria-label={`Ver ${ex?.name}`}><ExerciseImage ex={ex} mode="thumb" className="size-16" /></Link>
              <div className="min-w-0 flex-1">
                <Link to={`/ejercicios/${i.exerciseId}`} className="font-medium hover:text-arc">{ex?.name ?? 'Ejercicio eliminado'}</Link>
                <p className="num">{r.sets} × {fmtReps(r, ex)} · <span className={r.weightKg == null && ex && needsWeight(ex) ? 'text-warn' : 'text-arc'}>{fmtLoad(r.weightKg, u, ex)}</span></p>
                <p className="text-sm text-dim">Descanso {fmtRest(r.restSec)}{ex && needsWeight(ex) && i.weightKg != null ? ` · ${weightSourceLabel[i.weightSource]}` : ''}{i.note ? ` · ${i.note}` : ''}</p>
                {miss.length > 0 && <p className="text-sm text-warn">Falta en {here.gymName}: {miss.join(', ')}</p>}
              </div>
              {editable && <button className="btn btn-ghost" onClick={() => setEdit(i)} aria-label={`Editar ${ex?.name}`}><Icon name="edit" /></button>}
            </li>)
        })}
      </ul>
      {editable && <div className="mt-3"><AddExercise program={program} day={day} /></div>}
      {live && <ItemEditor key={live.id} program={program} day={day} item={live} onClose={() => setEdit(null)} />}
    </Panel>
  )
}
