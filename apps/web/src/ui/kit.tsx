import { useEffect, useId, useRef, type ReactNode } from 'react'

const PATHS: Record<string, string> = {
  dumb: 'M9 12h6M6 7v10M9 8v8M15 8v8M18 7v10M3 10v4M21 10v4', copy: 'M8 8h12v12H8zM4 16V4h12', home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5M10 20v-6h4v6', plan: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  chart: 'M4 20V4M4 20h16M8 16l4-5 3 3 5-7', more: 'M5 12h.01M12 12h.01M19 12h.01', check: 'm5 12 5 5 9-10', x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7', swap: 'M4 8h14l-4-4M20 16H6l4 4', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6',
  pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v6m-3-3 3 3 3-3', share: 'M12 15V4m-4 4 4-4 4 4M5 13v7h14v-7', target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', note: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2', list: 'M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h12', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', play: 'M7 4v16l13-8z', trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4M12 13v4M8 20h8M10 17h4', alert: 'M12 4 2.5 20h19zM12 10v5M12 17.5v.01',
}
export const Icon = ({ name, size = 20, className = '' }: { name: string; size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export const Panel = ({ title, action, hot, className = '', children }: { title?: ReactNode; action?: ReactNode; hot?: boolean; className?: string; children: ReactNode }) => (
  <section className={`panel ${hot ? 'panel-hot' : ''} ${className}`}>
    {(title || action) && <div className="mb-3 flex min-h-8 items-center justify-between gap-3">{title && <h2 className="text-lg">{title}</h2>}{action}</div>}
    {children}
  </section>
)

export const Bar = ({ value, max, tone = 'arc', label }: { value: number; max: number; tone?: 'arc' | 'arcane' | 'good'; label: string }) => {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden bg-[#1a2546]">
      <div className="h-full transition-[width] duration-500" style={{ width: `${p}%`, background: `var(--color-${tone})` }} />
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => { const d = ref.current; if (open && d && !d.open) d.showModal(); if (!open && d?.open) d.close() }, [open])
  if (!open) return null
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      className={`m-auto w-[calc(100%-1.5rem)] bg-transparent p-0 backdrop:bg-[#03050cd9] ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      <div className="panel rise flex max-h-[88dvh] flex-col">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={id} className="pt-1.5 text-xl">{title}</h2>
          <button className="btn btn-ghost -mt-1 -mr-2" onClick={onClose} aria-label="Cerrar"><Icon name="x" /></button>
        </div>
        {/* Desplaza solo el contenido: el marco y el botón de cerrar quedan fijos. */}
        <div className="-mx-4 -mb-4 min-h-0 overflow-y-auto px-4 pb-4">{children}</div>
      </div>
    </dialog>
  )
}

export const Confirm = ({ open, title, body, action, danger, onYes, onNo }: { open: boolean; title: string; body: ReactNode; action: string; danger?: boolean; onYes: () => void; onNo: () => void }) => (
  <Modal open={open} onClose={onNo} title={title}>
    <div className="text-dim">{body}</div>
    <div className="mt-5 flex flex-wrap justify-end gap-2"><button className="btn" onClick={onNo}>Cancelar</button><button className={`btn ${danger ? 'btn-bad' : 'btn-main'}`} onClick={onYes}>{action}</button></div>
  </Modal>
)

export function Chips<T extends string | number>({ options, value, onChange, label, multi }: { options: readonly { value: T; label: ReactNode }[]; value: readonly T[]; onChange: (v: T[]) => void; label: string; multi?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value)
        return <button type="button" key={o.value} className="chip" aria-pressed={on} onClick={() => onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}>{o.label}</button>
      })}
    </div>
  )
}
export const Field = ({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) => (
  <label className="block"><span className="mb-1 block font-medium">{label}</span>{children}{hint && !error && <span className="mt-1 block text-sm text-dim">{hint}</span>}{error && <span role="alert" className="mt-1 block text-sm text-bad">{error}</span>}</label>
)
export const Page = ({ title, sub, action, children }: { title: string; sub?: ReactNode; action?: ReactNode; children: ReactNode }) => (
  <div className="rise space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl sm:text-3xl">{title}</h1>{sub && <p className="mt-1 text-dim">{sub}</p>}</div>{action}</header>
    {children}
  </div>
)
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="py-6 text-center text-dim"><p className="mx-auto max-w-md">{children}</p>{action && <div className="mt-4">{action}</div>}</div>
export const Stat = ({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) => (
  <div><dt className="text-sm text-dim">{label}</dt><dd className="num text-2xl font-semibold">{value}</dd>{sub && <dd className="text-sm text-dim">{sub}</dd>}</div>
)
export const Warn = ({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'bad' | 'arc' }) => (
  <div className="flex gap-3 border border-edge bg-[#0a1122] p-3" style={{ borderColor: `color-mix(in srgb, var(--color-${tone}) 55%, transparent)` }}><span style={{ color: `var(--color-${tone})` }}><Icon name="alert" /></span><div>{children}</div></div>
)
/** Emblema de rango: hexágono propio de la aplicación. */
export const RankBadge = ({ rank, size = 72 }: { rank: string; size?: number }) => (
  <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Rango ${rank}`} className="shrink-0">
    <defs><linearGradient id="rk" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#38b6ff" /><stop offset="1" stopColor="#8f6bff" /></linearGradient></defs>
    <path d="M50 4 90 27v46L50 96 10 73V27z" fill="#0b1530" stroke="url(#rk)" strokeWidth="4" /><path d="M50 14 81 32v36L50 86 19 68V32z" fill="none" stroke="#2f4a86" strokeWidth="1.5" />
    <text x="50" y="66" textAnchor="middle" fontFamily="Chakra Petch" fontWeight="700" fontSize="46" fill="#eef3ff">{rank}</text>
  </svg>
)
