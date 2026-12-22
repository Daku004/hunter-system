import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { phaseLabel } from '@hunter/core/domain/labels'
import { evaluateCycle, proposeFresh } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { currentWeek, cycleEnd, cycleFinished } from '@hunter/core/training/schedule'
import { fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { useData } from '@/ui/data'
import { Confirm, Empty, Page, Panel } from '@/ui/kit'
import { DayCard } from '@/ui/DayCard'
import { GymFit } from '@/ui/Gear'
import { ExportPlan } from '@/ui/ExportPlan'

export function Plan() {
  const { active: p, proposal, today, sessions } = useData(), nav = useNavigate()
  const [week, setWeek] = useState(p ? currentWeek(p, today) : 1), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false)
  if (!p) return <Page title="Plan"><Panel><Empty action={proposal ? <Link className="btn btn-main" to="/propuesta">Revisar propuesta</Link> : <button className="btn btn-main" onClick={async () => { if (await attempt(proposeFresh)) nav('/propuesta') }}>Generar un plan</button>}>{proposal ? 'Tienes una propuesta pendiente de aprobar.' : 'No tienes un plan activo.'}</Empty></Panel></Page>
  const phase = p.phases.find((x) => x.week === week)!, ended = cycleFinished(p, sessions, today)
  const evaluate = async () => { setAsk(false); setBusy(true); const r = await attempt(() => evaluateCycle(p.id)); setBusy(false); if (r) nav(`/informe/${r.report.id}`) }
  return (
    <Page title={p.name} sub={`${p.goalText}. Del ${fmtShort(p.startDate)} al ${fmtShort(cycleEnd(p))}.${p.gymName ? ` ${p.gymName}.` : ''}`} action={<ExportPlan program={p} />}>
      <GymFit program={p} />
      <Panel>
        <div role="group" aria-label="Semana" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{p.phases.map((f) => <button key={f.week} aria-pressed={f.week === week} className="chip flex-col items-start gap-0" onClick={() => setWeek(f.week)}><b className="font-display">Sem. {f.week}</b><span className="w-full truncate text-sm text-dim">{phaseLabel[f.phase]}</span></button>)}</div>
        <p className="mt-3">{phase.description} <span className="text-dim">Deja unas {phase.rir} repeticiones en reserva (RIR {phase.rir}).</span></p>
      </Panel>
      <div className="grid items-start gap-4 xl:grid-cols-2">{p.days.map((d) => <DayCard key={d.id} program={p} day={d} phase={phase} editable />)}</div>
      <Panel hot={ended} title="Evaluación mensual"><p className="text-dim">Analiza tus registros, crea un informe y propone el siguiente ciclo. Tu plan actual no cambia hasta que apruebes el nuevo.</p><button className={`btn mt-3 ${ended ? 'btn-main' : ''}`} disabled={busy} onClick={() => (ended ? evaluate() : setAsk(true))}>{ended ? 'Hacer evaluación' : 'Evaluar antes de terminar'}</button></Panel>
      {p.edits.length > 0 && <Panel><details><summary className="font-display font-semibold">Registro de cambios ({p.edits.length})</summary><ul className="mt-3 space-y-2">{[...p.edits].reverse().map((e, i) => <li key={i} className="flex gap-3"><span className="num w-16 shrink-0 text-dim">{fmtShort(toISO(new Date(e.at)))}</span><span>{e.text} <span className="text-dim">{e.source === 'usuario' ? 'Por ti' : 'Por el sistema'}</span></span></li>)}</ul></details></Panel>}
      <Confirm open={ask} title="Evaluar antes de tiempo" body={`El ciclo termina el ${fmtDay(cycleEnd(p)).toLowerCase()}. Con menos sesiones habrá menos datos y el sistema será más prudente. Podrás repetir la evaluación más adelante.`} action="Evaluar ahora" onNo={() => setAsk(false)} onYes={evaluate} />
    </Page>
  )
}
