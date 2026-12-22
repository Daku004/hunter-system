/** SUSTITUIR EJERCICIO durante la sesión: disponibilidad del momento y alternativas equivalentes. */
import { useState } from 'react'
import { TEMP_STATUS, type Entry, type Exercise, type Joint } from '@hunter/core/domain/schemas'
import { gearStatusLabel, muscleLabel, patternLabel } from '@hunter/core/domain/labels'
import { gearFor, missingGear } from '@hunter/core/arsenal/inventory'
import { alternatives, matchLabel, matchLevel } from '@hunter/core/training/selection'
import { setTemp } from '@/storage/arsenal'
import { attempt } from '@/ui/noticeQueue'
import { useData, useInvNow, useProfile } from './data'
import { ExerciseImage } from './ExerciseImage'
import { ExercisePicker } from './ExercisePicker'
import { Icon, Modal, Warn } from './kit'

export function SwapSheet({ entry, ex, exclude, onClose, onPick }: { entry: Entry; ex: Exercise; exclude: string[]; onClose: () => void; onPick: (e: Exercise) => void }) {
  const { inv, temp, exercises, gearMap } = useData(), p = useProfile(), now = useInvNow()
  const [all, setAll] = useState(false)
  const pain = entry.discomfort === 'dolor', done = entry.sets.filter((s) => s.done).length
  const gear = gearFor(ex, inv) ?? []
  const joints = Object.keys(ex.stress) as Joint[], load = (e: Exercise) => joints.reduce((a, j) => a + (e.stress[j] ?? 0), 0)
  // Con dolor se ordena antes lo que menos carga las mismas zonas.
  const found = alternatives(ex, exercises, p, now, exclude), list = pain ? [...found].sort((a, b) => load(a) - load(b)) : found
  const good = list.filter((e) => matchLevel(ex, e) >= 2).slice(0, 8), other = list.filter((e) => matchLevel(ex, e) === 1).slice(0, 6)
  const card = (e: Exercise) => (
    <li key={e.id} className="border border-edge bg-[#0a1122]">
      <div className="flex gap-3 p-2"><ExerciseImage ex={e} mode="thumb" className="size-20 shrink-0" />
        <div className="min-w-0 flex-1"><b className="font-medium">{e.name}</b><p className="text-sm text-arc">{matchLabel[matchLevel(ex, e)]}</p><p className="text-sm text-dim">{muscleLabel[e.primary]} · {gearFor(e, now)?.map((g) => g.name).join(', ') || 'Peso corporal'}</p></div></div>
      <div className="flex items-start gap-2 border-t border-edge p-2"><details className="min-w-0 flex-1"><summary className="flex min-h-11 items-center px-1">Ver instrucciones</summary><ExerciseImage ex={e} className="w-full" /><ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{e.steps.map((s) => <li key={s}>{s}</li>)}</ol></details><button className="btn btn-main shrink-0" aria-label={`Usar ${e.name}`} onClick={() => onPick(e)}>Usar</button></div>
    </li>)
  return (
    <Modal open onClose={onClose} title={`Sustituir ${ex.name}`} wide>
      <p className="text-dim">{patternLabel[ex.pattern]} · {[ex.primary, ...ex.secondary].map((m) => muscleLabel[m]).join(', ')}. Solo cambia la sesión de hoy{done ? `; se conserva lo que ya has hecho y el sustituto ocupa las series que faltan` : ''}.</p>
      {gear.length > 0 && <section className="mt-4"><h3>¿Qué pasa con el equipo?</h3><p className="mb-2 text-sm text-dim">Es un estado pasajero: tu inventario no cambia. «Ocupada» dura 45 minutos; el resto, hasta mañana.</p>
        <ul className="space-y-3">{gear.map((g) => { const t = temp.find((x) => x.id === g.id && x.until > Date.now()); return <li key={g.id}><p className="mb-1.5 font-medium">{g.name}</p><div role="group" aria-label={`Estado de ${g.name}`} className="flex flex-wrap gap-2">{TEMP_STATUS.map((s) => <button key={s} className="chip" aria-pressed={t?.status === s} onClick={() => attempt(() => setTemp([g.id], t?.status === s ? null : s))}>{gearStatusLabel[s]}</button>)}</div></li> })}</ul></section>}
      {!gearFor(ex, inv) && <div className="mt-4"><Warn>En «{inv.gymName}» falta: {missingGear(ex, inv, gearMap).join(', ')}.</Warn></div>}
      {pain && <div className="mt-4"><Warn tone="bad">Primero aparece lo que menos carga las mismas zonas. Si también molesta, déjalo por hoy.</Warn></div>}
      <h3 className="mt-5 mb-2">Alternativas equivalentes</h3>
      {good.length ? <ul className="grid items-start gap-3 sm:grid-cols-2">{good.map(card)}</ul> : <Warn>Ahora mismo no hay ningún ejercicio equivalente con el equipo disponible en «{inv.gymName}». Puedes dejar este ejercicio para el final, saltarlo o elegir otro trabajo.</Warn>}
      {other.length > 0 && <><h3 className="mt-5">Mismo músculo, otro movimiento</h3><p className="mb-2 text-sm text-dim">No son equivalentes: cambian el patrón o la función.</p><ul className="grid items-start gap-3 sm:grid-cols-2">{other.map(card)}</ul></>}
      <button className="btn btn-ghost mt-4 w-full" aria-expanded={all} onClick={() => setAll(!all)}><Icon name={all ? 'up' : 'down'} />{all ? 'Ocultar catálogo' : 'Buscar en todo el catálogo'}</button>
      {all && <div className="mt-3"><ExercisePicker inv={now} exclude={exclude} onPick={onPick} /></div>}
    </Modal>
  )
}
