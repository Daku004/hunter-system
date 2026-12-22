import { useState } from 'react'
import type { Exercise, PlanDay, PlanItem, Program } from '@hunter/core/domain/schemas'
import { loadSpec } from '@hunter/core/arsenal/inventory'
import { alternatives } from '@hunter/core/training/selection'
import { addItem, moveItem, removeItem, swapItem, updateItem } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { displayValue, fmtWeight, fromUnit } from '@hunter/core/lib/units'
import { useData, useProfile } from './data'
import { Confirm, Field, Icon, Modal } from './kit'
import { ExercisePicker } from './ExercisePicker'

export function ItemEditor({ program, day, item, onClose }: { program: Program; day: PlanDay; item: PlanItem; onClose: () => void }) {
  const { map, exercises, inv, invOf } = useData(), me = useProfile()
  const ex = map.get(item.exerciseId), name = ex?.name ?? 'Ejercicio'
  /** Los pesos se editan en la unidad que marca el equipo. */
  const p = { ...me, unit: ex ? loadSpec(ex, me.unit, invOf(program)).unit : me.unit }
  const [f, setF] = useState({ sets: String(item.sets), repMin: String(item.repMin), repMax: String(item.repMax), rest: String(item.restSec), weight: item.weightKg == null ? '' : String(displayValue(item.weightKg, p.unit)), note: item.note })
  const [err, setErr] = useState(''), [swap, setSwap] = useState(false), [del, setDel] = useState(false)
  const i = day.items.findIndex((x) => x.id === item.id)
  const save = async () => {
    const n = (s: string) => Number(s.replace(',', '.'))
    const sets = n(f.sets), lo = n(f.repMin), hi = n(f.repMax), rest = n(f.rest), w = f.weight.trim() === '' ? null : fromUnit(n(f.weight), p.unit)
    if (![sets, lo, hi, rest].every(Number.isInteger) || sets < 1 || sets > 10 || lo < 1 || hi > 600 || rest < 0 || rest > 600) return setErr('Usa números enteros: de 1 a 10 series y hasta 600 segundos de descanso.')
    if (lo > hi) return setErr('El mínimo de repeticiones no puede superar al máximo.')
    if (w != null && !(w >= 0 && w <= 1000)) return setErr('Revisa el peso.')
    const sameW = f.weight === (item.weightKg == null ? '' : String(displayValue(item.weightKg, p.unit)))
    const diff = [sets !== item.sets && `series ${item.sets} a ${sets}`, (lo !== item.repMin || hi !== item.repMax) && `repeticiones ${item.repMin}-${item.repMax} a ${lo}-${hi}`, !sameW && `peso ${fmtWeight(item.weightKg, p.unit)} a ${fmtWeight(w, p.unit)}`, rest !== item.restSec && `descanso ${item.restSec} a ${rest} s`, f.note !== item.note && 'nota'].filter(Boolean)
    if (diff.length) await attempt(() => updateItem(program.id, day.id, item.id, { sets, repMin: lo, repMax: hi, restSec: rest, note: f.note, ...(sameW ? {} : { weightKg: w, weightSource: w == null ? 'por-calibrar' : 'manual' }) }, `${name}: ${diff.join(', ')}.`), 'Cambios guardados')
    onClose()
  }
  const inp = (k: keyof typeof f, label: string) => <Field label={label}><input className="field num" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  return (
    <>
      <Modal open={!swap && !del} onClose={onClose} title={name}>
        <div className="grid grid-cols-2 gap-3">{inp('sets', 'Series')}{inp('weight', `${ex?.loadType === 'asistida' ? 'Ayuda' : 'Peso'} (${p.unit}${ex?.perHand ? ' por mano' : ''})`)}{inp('repMin', ex?.metric === 'segundos' ? 'Segundos mín.' : 'Reps mín.')}{inp('repMax', ex?.metric === 'segundos' ? 'Segundos máx.' : 'Reps máx.')}{inp('rest', 'Descanso (s)')}</div>
        <div className="mt-3"><Field label="Nota"><input className="field" maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></div>
        {err && <p role="alert" className="mt-2 text-bad">{err}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" onClick={() => setSwap(true)}><Icon name="swap" size={18} />Cambiar ejercicio</button>
          <button className="btn" disabled={i === 0} aria-label="Subir en el orden" onClick={() => attempt(() => moveItem(program.id, day.id, item.id, -1, name))}><Icon name="up" /></button>
          <button className="btn" disabled={i === day.items.length - 1} aria-label="Bajar en el orden" onClick={() => attempt(() => moveItem(program.id, day.id, item.id, 1, name))}><Icon name="down" /></button>
          <button className="btn btn-bad" disabled={day.items.length === 1} onClick={() => setDel(true)}><Icon name="trash" size={18} />Eliminar</button>
        </div>
        <button className="btn btn-main mt-4 w-full" onClick={save}>Guardar</button>
      </Modal>
      <Modal open={swap} onClose={() => setSwap(false)} title={`Cambiar ${name}`} wide>
        <ExercisePicker exclude={day.items.map((x) => x.exerciseId)} suggested={ex ? alternatives(ex, exercises, p, inv, day.items.map((x) => x.exerciseId)) : []} onPick={async (e) => { await attempt(() => swapItem(program.id, day.id, item, e, name), `Cambiado por ${e.name}`); onClose() }} />
      </Modal>
      <Confirm open={del} title={`Eliminar ${name}`} body="Se quita del plan. Tus registros anteriores se conservan." action="Eliminar" danger onNo={() => setDel(false)} onYes={async () => { await attempt(() => removeItem(program.id, day.id, item.id, name), 'Ejercicio eliminado'); onClose() }} />
    </>
  )
}
export function AddExercise({ program, day }: { program: Program; day: PlanDay }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="btn w-full" onClick={() => setOpen(true)}><Icon name="plus" size={18} />Añadir ejercicio</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Añadir ejercicio" wide><ExercisePicker exclude={day.items.map((x) => x.exerciseId)} onPick={async (e: Exercise) => { await attempt(() => addItem(program.id, day.id, e), `${e.name} añadido`); setOpen(false) }} /></Modal>
    </>
  )
}
