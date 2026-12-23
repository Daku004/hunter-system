import { useEffect, useState } from 'react'
import { Icon } from './kit'

/** Control grande de − / + con entrada directa. Cada cambio se confirma al momento. */
export function Stepper({ label, value, step, max, onChange, integer }: { label: string; value: number | null; step: number; max: number; onChange: (v: number | null) => void; integer?: boolean }) {
  const show = (v: number | null) => (v == null ? '' : String(v).replace('.', ','))
  const [txt, setTxt] = useState(show(value))
  useEffect(() => setTxt((t) => (Number(t.replace(',', '.')) === value && t !== '' ? t : show(value))), [value])
  const bump = (d: number) => onChange(Math.min(max, Math.max(0, Math.round(((value ?? 0) + d) * 100) / 100)))
  const type = (s: string) => {
    setTxt(s)
    if (s.trim() === '') return onChange(null)
    const n = Number(s.replace(',', '.'))
    if (Number.isFinite(n) && n >= 0 && n <= max && (!integer || Number.isInteger(n))) onChange(n)
  }
  return (
    <div className="min-w-0 flex-1" role="group" aria-label={label}>
      <p className="mb-1 text-center text-sm text-dim">{label}</p>
      <div className="flex">
        <button className="btn h-14 w-12 min-w-0 shrink-0 px-0 max-[345px]:w-10" aria-label={`Menos ${label}`} onClick={() => bump(-step)}><Icon name="minus" /></button>
        <input className="num h-14 w-full min-w-0 border-y border-line bg-[#070c1a] text-center text-2xl font-semibold outline-none focus:bg-raise" inputMode={integer ? 'numeric' : 'decimal'} aria-label={label} placeholder="–" value={txt} onFocus={(e) => e.target.select()} onChange={(e) => type(e.target.value)} onBlur={() => setTxt(show(value))} />
        <button className="btn h-14 w-12 min-w-0 shrink-0 px-0 max-[345px]:w-10" aria-label={`Más ${label}`} onClick={() => bump(step)}><Icon name="plus" /></button>
      </div>
    </div>
  )
}
