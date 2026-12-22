import { useEffect } from 'react'
import { dismiss, useNotices, type UiNotice } from '@/ui/noticeQueue'
import { Icon, RankBadge } from './kit'
import { beep } from './sound'
import { useData } from './data'

const big = (n: UiNotice) => n.kind === 'logro' || n.kind === 'nivel' || n.kind === 'rango'
export function Notices() {
  const list = useNotices()
  const modal = list.find(big), toasts = list.filter((n) => !big(n)).slice(0, 3)
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 p-3 pt-[max(.75rem,env(safe-area-inset-top))]" role="status" aria-live="polite">
        {toasts.map((n) => <Toast key={n.key} n={n} />)}
      </div>
      {modal && <Unlock key={modal.key} n={modal} />}
    </>
  )
}
function Toast({ n }: { n: UiNotice }) {
  useEffect(() => { const t = setTimeout(() => dismiss(n.key), n.kind === 'error' ? 7000 : 3800); return () => clearTimeout(t) }, [n.key, n.kind])
  if (n.kind === 'nivel' || n.kind === 'rango') return null
  return (
    <button onClick={() => dismiss(n.key)} className="rise pointer-events-auto flex max-w-md items-center gap-3 border bg-raise px-4 py-2.5 text-left shadow-xl" style={{ borderColor: n.kind === 'error' ? 'var(--color-bad)' : 'var(--color-arc)' }}>
      <span className={n.kind === 'error' ? 'text-bad' : 'text-arc'}><Icon name={n.kind === 'error' ? 'alert' : n.kind === 'xp' ? 'up' : 'check'} /></span>
      <span>{n.title}</span>{n.kind === 'xp' && <b className="num whitespace-nowrap text-arc">+{n.amount} XP</b>}
    </button>
  )
}
function Unlock({ n }: { n: UiNotice }) {
  const { settings } = useData()
  useEffect(() => {
    if (settings.restSound) beep('unlock')
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(n.key) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [n.key, settings.restSound])
  const [head, title, detail] = n.kind === 'nivel' ? ['Has subido de nivel', `Nivel ${n.level}`, 'La constancia tiene recompensa.']
    : n.kind === 'rango' ? ['Nuevo rango', `Rango ${n.rank}`, 'Un reconocimiento del juego a tu progreso y cumplimiento.']
    : n.kind === 'logro' ? ['Logro desbloqueado', n.title, n.detail] : ['', '', '']
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-[#03050ce6] p-4" role="alertdialog" aria-modal="true" aria-label={`${head}: ${title}`}>
      <div className="panel panel-hot unlock w-full max-w-sm text-center">
        <div className="relative mx-auto mt-2 mb-4 grid size-24 place-items-center">
          <span className="ring absolute inset-3 rounded-full border-2 border-arc" />
          {n.kind === 'rango' ? <RankBadge rank={n.rank} size={96} /> : n.kind === 'nivel' ? <span className="num text-6xl font-bold text-arc">{n.level}</span> : <Icon name="trophy" size={64} className="text-arcane" />}
        </div>
        <p className="text-dim">{head}</p><h2 className="mt-1 text-2xl">{title}</h2><p className="mt-2 text-dim">{detail}</p>
        <button autoFocus className="btn btn-main mt-5 w-full" onClick={() => dismiss(n.key)}>Continuar</button>
      </div>
    </div>
  )
}
