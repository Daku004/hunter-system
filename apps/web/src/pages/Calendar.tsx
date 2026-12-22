import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Program, Scheduled } from '@hunter/core/domain/schemas'
import { DAY_NAMES, DAY_SHORT } from '@hunter/core/domain/labels'
import { changeWeekdays, moveSlot, skipSlot, startSession } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { cycleEnd, slotState, type SlotState } from '@hunter/core/training/schedule'
import { addDays, fmtDay, fmtMonth, mondayOf, parse, toISO, weekday } from '@hunter/core/lib/dates'
import { useData, useProfile } from '@/ui/data'
import { Chips, Icon, Modal, Page, Panel } from '@/ui/kit'

const LOOK: Record<SlotState, { label: string; color: string; icon: string }> = {
  completada: { label: 'Completada', color: 'var(--color-good)', icon: 'check' }, parcial: { label: 'Parcial', color: 'var(--color-warn)', icon: 'minus' }, activa: { label: 'En curso', color: 'var(--color-arc)', icon: 'play' },
  omitida: { label: 'Omitida', color: 'var(--color-dim)', icon: 'x' }, hoy: { label: 'Hoy', color: 'var(--color-arc)', icon: 'target' }, pendiente: { label: 'Pendiente', color: 'var(--color-arc)', icon: 'clock' }, atrasada: { label: 'Sin hacer', color: 'var(--color-bad)', icon: 'alert' },
}
export function Calendar() {
  const d = useData(), p = useProfile(), nav = useNavigate()
  const [month, setMonth] = useState(d.today.slice(0, 7) + '-01'), [sel, setSel] = useState(d.today), [act, setAct] = useState<{ p: Program; s: Scheduled } | null>(null), [to, setTo] = useState(''), [days, setDays] = useState<number[] | null>(null)
  const plans = d.programs.filter((x) => x.status === 'activo' || x.status === 'archivado')
  const shift = (n: number) => { const x = parse(month); setMonth(toISO(new Date(x.getFullYear(), x.getMonth() + n, 1, 12))) }
  const start = mondayOf(month), count = Math.ceil((weekday(month) + new Date(parse(month).getFullYear(), parse(month).getMonth() + 1, 0).getDate()) / 7) * 7
  const at = (date: string) => plans.flatMap((pl) => pl.schedule.filter((s) => s.date === date).map((s) => ({ pl, s, st: slotState(s, d.sessions.filter((x) => x.programId === pl.id), d.today) }))).filter((x) => x.pl.status === 'activo' || x.st === 'completada' || x.st === 'parcial')
  // Una sesión hecha otro día se muestra en la fecha en que se hizo.
  const did = (date: string) => d.sessions.filter((s) => s.date === date && s.status !== 'activa' && !at(date).some((x) => x.s.id === s.scheduledId && x.pl.id === s.programId))
  const evalDay = d.active && addDays(cycleEnd(d.active), 1)
  const special = (date: string) => date === evalDay || d.reports.some((r) => toISO(new Date(r.createdAt)) === date)
  const list = at(sel), extra = did(sel)
  const closeAct = () => { setAct(null); setTo('') }
  return (
    <Page title="Calendario" action={d.active && <button className="btn" onClick={() => setDays(p.trainingDays)}>Cambiar mis días</button>}>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel>
          <div className="mb-3 flex items-center justify-between"><button className="btn btn-ghost" aria-label="Mes anterior" onClick={() => shift(-1)}><Icon name="left" /></button><h2 className="text-lg first-letter:uppercase">{fmtMonth(month)}</h2><button className="btn btn-ghost" aria-label="Mes siguiente" onClick={() => shift(1)}><Icon name="right" /></button></div>
          <div className="grid grid-cols-7 gap-1 text-center text-sm text-dim">{DAY_SHORT.map((x, i) => <abbr key={i} title={DAY_NAMES[i]} className="no-underline">{x}</abbr>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">{Array.from({ length: count }, (_, i) => addDays(start, i)).map((date) => {
            const xs = at(date), ex = did(date), out = date.slice(0, 7) !== month.slice(0, 7)
            const lab = [fmtDay(date), ...xs.map((x) => LOOK[x.st].label), ...ex.map(() => 'Entrenamiento hecho'), !xs.length && !ex.length ? 'Descanso' : '', special(date) ? 'Evaluación' : ''].filter(Boolean).join(', ')
            return (
              <button key={date} aria-label={lab} aria-pressed={sel === date} onClick={() => setSel(date)} className={`num flex aspect-square min-h-11 flex-col items-center justify-start gap-0.5 border pt-1 ${sel === date ? 'border-arc bg-[#12305a]' : date === d.today ? 'border-[#4a6bb8]' : 'border-transparent hover:border-edge'} ${out ? 'opacity-35' : ''}`}>
                <span className={date === d.today ? 'font-bold text-arc' : ''}>{parse(date).getDate()}</span>
                <span className="flex">{xs.map((x) => <span key={x.s.id} style={{ color: LOOK[x.st].color }}><Icon name={LOOK[x.st].icon} size={16} /></span>)}{ex.map((x) => <span key={x.id} className="text-good"><Icon name="check" size={16} /></span>)}{special(date) && <span className="text-arcane"><Icon name="trophy" size={16} /></span>}</span>
              </button>)
          })}</div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-dim">{(['completada', 'parcial', 'pendiente', 'atrasada', 'omitida'] as const).map((k) => <li key={k} className="flex items-center gap-1"><span style={{ color: LOOK[k].color }}><Icon name={LOOK[k].icon} size={16} /></span>{LOOK[k].label}</li>)}<li className="flex items-center gap-1"><span className="text-arcane"><Icon name="trophy" size={16} /></span>Evaluación</li></ul>
        </Panel>
        <Panel title={fmtDay(sel)}>
          {!list.length && !extra.length && <p className="text-dim">{sel === evalDay ? '' : 'Día de descanso.'}</p>}
          {sel === evalDay && <p>Toca la evaluación mensual: el sistema analizará tu ciclo y propondrá el siguiente.</p>}
          <ul className="space-y-3">{list.map(({ pl, s, st }) => {
            const day = pl.days.find((x) => x.id === s.dayId), ses = d.sessions.find((x) => x.scheduledId === s.id && x.programId === pl.id && !x.excluded)
            return (
              <li key={s.id} className="border border-edge p-3"><b className="font-display text-lg">{day?.name}</b><p className="flex items-center gap-1" style={{ color: LOOK[st].color }}><Icon name={LOOK[st].icon} size={16} />{LOOK[st].label}{s.skipped === 'salud' && ' por salud o recuperación'}</p>
                {ses && ses.date !== s.date && <p className="text-sm text-dim">Hecha el {fmtDay(ses.date).toLowerCase()}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {ses ? <button className="btn" onClick={() => nav(ses.status === 'activa' ? `/sesion/${ses.id}` : `/historial/sesion/${ses.id}`)}>{ses.status === 'activa' ? 'Continuar' : 'Ver resultados'}</button> : pl.status === 'activo' && (s.skipped ? <button className="btn" onClick={() => attempt(() => skipSlot(pl.id, s.id, undefined))}>Recuperar</button> : <><button className="btn btn-main" onClick={async () => { const id = await attempt(() => startSession(pl, s)); if (id) nav(`/sesion/${id}`) }}>Empezar</button><button className="btn" onClick={() => { setAct({ p: pl, s }); setTo(s.date > d.today ? s.date : d.today) }}>Mover u omitir</button></>)}
                </div></li>)
          })}{extra.map((s) => <li key={s.id} className="border border-edge p-3"><b className="font-display text-lg">{s.dayName}</b><p className="text-good">Hecha este día</p><button className="btn mt-2" onClick={() => nav(`/historial/sesion/${s.id}`)}>Ver resultados</button></li>)}</ul>
        </Panel>
      </div>
      <Modal open={!!act} onClose={closeAct} title="Mover u omitir sesión">{act && <div className="space-y-4">
        <label className="block"><span className="mb-1 block">Nueva fecha</span><input type="date" className="field" min={d.today} max={cycleEnd(act.p)} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {act.p.schedule.some((s) => s.id !== act.s.id && s.date === to) && <p className="text-warn">Ese día ya tiene otra sesión. Es mejor dejar espacio para recuperarte.</p>}
        <button className="btn btn-main w-full" disabled={!to || to < d.today || to > cycleEnd(act.p)} onClick={async () => { await attempt(() => moveSlot(act.p.id, act.s.id, to), 'Sesión movida'); setSel(to); closeAct() }}>Mover a esta fecha</button>
        <div className="border-t border-edge pt-4"><p className="mb-2">¿Prefieres no hacerla?</p><div className="grid gap-2"><button className="btn" onClick={async () => { await attempt(() => skipSlot(act.p.id, act.s.id, 'salud'), 'Descanso anotado. No afecta a tu racha.'); closeAct() }}>Omitir por molestia, enfermedad o recuperación</button><button className="btn" onClick={async () => { await attempt(() => skipSlot(act.p.id, act.s.id, 'otro'), 'Sesión omitida'); closeAct() }}>Omitir por otro motivo</button></div><p className="mt-2 text-sm text-dim">Descansar por salud no reduce tu cumplimiento ni rompe tu racha.</p></div>
      </div>}</Modal>
      <Modal open={!!days} onClose={() => setDays(null)} title="Cambiar mis días">{days && d.active && (() => { const n = d.active.days.length; return <><p className="mb-3 text-dim">Elige {n} {n === 1 ? 'día' : 'días'} para las sesiones que quedan. Lo ya hecho no cambia. Para entrenar más o menos días, edita tu perfil.</p><Chips multi label="Días" value={days} onChange={setDays} options={DAY_NAMES.map((x, i) => ({ value: i, label: x }))} /><button className="btn btn-main mt-4 w-full" disabled={days.length !== n} onClick={async () => { await attempt(() => changeWeekdays(d.active!, days), 'Calendario actualizado'); setDays(null) }}>Aplicar ({days.length} de {n})</button></> })()}</Modal>
    </Page>
  )
}
