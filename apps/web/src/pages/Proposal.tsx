import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { PlanChange } from '@hunter/core/domain/schemas'
import { phaseLabel } from '@hunter/core/domain/labels'
import { approveProgram, proposeFresh, rejectProgram, toggleChange } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { addDays, fmtDay } from '@hunter/core/lib/dates'
import { useData } from '@/ui/data'
import { Confirm, Empty, Field, Page, Panel, Warn } from '@/ui/kit'
import { DayCard } from '@/ui/DayCard'
import { GymFit } from '@/ui/Gear'
import { ExportPlan } from '@/ui/ExportPlan'

const typeLabel: Record<PlanChange['type'], string> = { carga: 'Carga', series: 'Series', repeticiones: 'Repeticiones', ejercicio: 'Cambio de ejercicio', descarga: 'Recuperación', mantener: 'Se mantiene', estructura: 'Estructura' }

export function Proposal() {
  const { proposal: p, active, today, reports, sessions } = useData()
  const nav = useNavigate()
  const [start, setStart] = useState(() => (sessions.some((x) => x.date === today && x.status !== 'activa') ? addDays(today, 1) : today)), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false)
  if (!p) return <Page title="Propuesta"><Panel><Empty action={<button className="btn btn-main" onClick={() => attempt(proposeFresh)}>Crear propuesta</button>}>No hay ninguna propuesta pendiente.</Empty></Panel></Page>
  const real = p.changes.filter((c) => c.patch || c.phasePatch || c.type === 'estructura'), keep = p.changes.filter((c) => !real.includes(c))
  const report = reports.find((r) => r.programId === p.previousId)
  const approve = async () => { setAsk(false); setBusy(true); if (await attempt(async () => { await approveProgram(p.id, start); return true }, 'Plan activado')) nav('/'); setBusy(false) }
  return (
    <Page title={p.name} sub={`${p.goalText}. ${p.days.length} ${p.days.length === 1 ? 'sesión' : 'sesiones'} por semana durante 4 semanas.${p.gymName ? ` ${p.gymName}.` : ''}`} action={<ExportPlan program={p} />}>
      <Warn tone="arc">Es una propuesta: revísala, edita lo que quieras y apruébala cuando te convenza.{active && ' Tu plan actual sigue activo hasta entonces.'}</Warn>
      <GymFit program={p} />
      {p.warnings.map((w) => <Warn key={w}>{w}</Warn>)}
      {p.changes.length > 0 && (
        <Panel title={p.baseDays ? 'Cambios propuestos' : 'Cambios incluidos'} action={report && <Link className="btn btn-ghost" to={`/informe/${report.id}`}>Ver informe</Link>}>
          {real.length ? <ul className="divide-y divide-edge">{real.map((c) => {
            const fixed = c.type === 'estructura' || !p.baseDays
            return (
              <li key={c.id} className="py-3"><label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#38b6ff]" checked={c.accepted} disabled={fixed} onChange={(e) => attempt(() => toggleChange(p.id, c.id, e.target.checked))} />
                <span><span className="tag mr-2">{typeLabel[c.type]}</span><b className="font-medium">{c.summary}</b><span className="mt-0.5 block text-dim">{c.reason}</span></span>
              </label></li>)
          })}</ul> : <p className="text-dim">No hay cambios que aplicar: los datos aconsejan mantener el plan.</p>}
          {p.baseDays && real.some((c) => c.type !== 'estructura') && <p className="mt-2 text-sm text-dim">Desmarca lo que no quieras. Si editas un ejercicio a mano, los cambios marcados quedarán fijados.</p>}
          {keep.length > 0 && <details className="mt-3 border-t border-edge pt-3"><summary className="font-medium">Lo que se mantiene y por qué ({keep.length})</summary><ul className="mt-2 space-y-2">{keep.map((c) => <li key={c.id}><b className="font-medium">{c.summary}</b><span className="block text-dim">{c.reason}</span></li>)}</ul></details>}
        </Panel>
      )}
      <Panel title="Las 4 semanas"><ol className="grid gap-3 sm:grid-cols-2">{p.phases.map((f) => <li key={f.week} className="border-l-2 border-arcane pl-3"><b className="font-display">Semana {f.week}: {phaseLabel[f.phase]}</b><p className="text-dim">{f.description} Deja unas {f.rir} repeticiones en reserva.</p></li>)}</ol></Panel>
      <div className="grid gap-4 xl:grid-cols-2">{p.days.map((d) => <DayCard key={d.id} program={p} day={d} editable />)}</div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Metas del mes"><ul className="list-disc space-y-1 pl-5">{p.targets.map((t) => <li key={t}>{t}</li>)}</ul></Panel>
        <Panel title="Recuperación"><ul className="list-disc space-y-1 pl-5">{p.recovery.map((t) => <li key={t}>{t}</li>)}</ul></Panel>
      </div>
      <Panel hot title="Aprobar plan">
        <Field label="Fecha de inicio" hint={start ? `Empieza el ${fmtDay(start).toLowerCase()} y termina el ${fmtDay(addDays(start, 27)).toLowerCase()}.` : undefined}><input type="date" className="field max-w-60" min={today} max={addDays(today, 60)} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <p className="mt-3 text-sm text-dim">Las recomendaciones son orientativas y no sustituyen a un entrenador ni a un profesional sanitario.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-main" disabled={busy || !start || start < today} onClick={() => (active ? setAsk(true) : approve())}>Aprobar y empezar</button>
          <button className="btn" disabled={busy} onClick={() => attempt(proposeFresh, 'Propuesta creada desde cero')}>Generar desde cero</button>
          {active ? <button className="btn btn-bad" onClick={async () => { await attempt(() => rejectProgram(p.id)); nav('/') }}>Rechazar</button> : <Link className="btn" to="/perfil">Cambiar mi perfil</Link>}
        </div>
      </Panel>
      <Confirm open={ask} title="Sustituir el plan actual" body={`«${active?.name}» pasará al historial con todos sus registros.${reports.some((r) => r.programId === active?.id) ? '' : ' Todavía no has evaluado ese ciclo: puedes hacerlo antes para que el nuevo plan use tus resultados.'}`} action="Sustituir" onNo={() => setAsk(false)} onYes={approve} />
    </Page>
  )
}
