import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Program } from '@hunter/core/domain/schemas'
import { muscleLabel, phaseLabel } from '@hunter/core/domain/labels'
import { evaluateCycle, proposeFresh, startSession } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { cycleEnd, cycleFinished, currentWeek, nextSlot, programSessions, slotState } from '@hunter/core/training/schedule'
import { dayMinutes } from '@hunter/core/training/generator'
import { activeMissions } from '@hunter/core/rpg/missions'
import { finished } from '@hunter/core/adaptation/performance'
import { diffDays, fmtDay } from '@hunter/core/lib/dates'
import { useData, useProfile } from '@/ui/data'
import { Bar, Empty, Icon, Panel, RankBadge, Stat, Warn } from '@/ui/kit'
import { GymFit } from '@/ui/Gear'
import { MissionRow } from '@/ui/MissionRow'

export function Dashboard() {
  const d = useData(), p = useProfile(), { stats, active, today } = d
  const m = activeMissions(d, today)
  return (
    <div className="rise space-y-4">
      <Panel hot>
        <div className="flex items-center gap-4">
          <Link to="/misiones" aria-label="Ver misiones y rango"><RankBadge rank={stats.rank} size={84} /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl">{p.alias}</h1>
            <p className="num text-lg"><span className="text-arc">Nivel {stats.level.level}</span> · Rango {stats.rank}</p>
            <div className="mt-2"><Bar value={stats.level.into} max={stats.level.need} label="Experiencia hacia el siguiente nivel" /></div>
            <p className="num mt-1 text-sm text-dim">{stats.level.into} de {stats.level.need} XP · {stats.level.total} en total</p>
          </div>
        </div>
      </Panel>
      {d.proposal && <Panel hot title="Tienes una propuesta de plan"><p className="text-dim">«{d.proposal.name}» espera tu revisión. Nada cambia hasta que la apruebes.</p><Link to="/propuesta" className="btn btn-main mt-3">Revisar propuesta</Link></Panel>}
      {active && !d.proposal && <GymFit program={active} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {active ? <NextWorkout program={active} /> : <Panel title="Sin plan activo"><Empty action={<button className="btn btn-main" onClick={() => attempt(proposeFresh)}>Generar un plan</button>}>Genera un plan a partir de tu perfil para empezar.</Empty></Panel>}
        <Panel title="Misiones de hoy" action={<Link className="btn btn-ghost" to="/misiones">Ver todas</Link>}><ul className="space-y-3">{m.daily.map((x) => <MissionRow key={x.key} m={x} />)}</ul></Panel>
        <Panel title="Tu progreso" action={<Link className="btn btn-ghost" to="/progreso">Detalles</Link>}>
          <dl className="grid grid-cols-2 gap-4"><Stat label="Días entrenados este mes" value={stats.monthWorkouts} /><Stat label="Esta semana" value={stats.weekPlanned ? `${stats.weekDone} de ${stats.weekPlanned}` : stats.weekDone} /><Stat label="Semanas seguidas" value={stats.streak} /><Stat label="Récords personales" value={stats.records.length} /></dl>
        </Panel>
        {active && <Panel title="Objetivo del mes">
          <p className="font-medium">{active.goalText}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-dim">{active.targets.map((t) => <li key={t}>{t}</li>)}</ul>
          {(() => { const own = programSessions(active, d.sessions).filter(finished).length, due = active.schedule.filter((s) => s.skipped !== 'salud').length; return <div className="mt-3"><Bar tone="arcane" value={own} max={due} label="Sesiones del ciclo" /><p className="num mt-1 text-sm text-dim">{own} de {due} sesiones del ciclo</p></div> })()}
        </Panel>}
      </div>
    </div>
  )
}

function NextWorkout({ program }: { program: Program }) {
  const d = useData(), nav = useNavigate(), { today, sessions, map, open } = d
  const [busy, setBusy] = useState(false)
  if (cycleFinished(program, sessions, today)) {
    const report = d.reports.find((r) => r.programId === program.id)
    return (
      <Panel hot title="Ciclo terminado"><p className="text-dim">{report ? 'Ya tienes tu informe. Revisa la propuesta para empezar el siguiente ciclo.' : 'Es momento de analizar tus registros y preparar el siguiente mes.'}</p>
        <div className="mt-3 flex flex-wrap gap-2"><button className={`btn ${report ? '' : 'btn-main'}`} disabled={busy} onClick={async () => { setBusy(true); const r = await attempt(() => evaluateCycle(program.id)); setBusy(false); if (r) nav(`/informe/${r.report.id}`) }}>{report ? 'Repetir evaluación' : 'Hacer evaluación mensual'}</button>{report && <Link className="btn" to={`/informe/${report.id}`}>Ver informe</Link>}</div></Panel>)
  }
  const slot = nextSlot(program, sessions, today)
  if (!slot) return null
  const day = program.days.find((x) => x.id === slot.dayId)!, st = slotState(slot, programSessions(program, sessions), today)
  const phase = program.phases.find((f) => f.week === slot.week)!
  const now = slot.date <= today, wait = diffDays(today, slot.date), left = diffDays(today, cycleEnd(program))
  return (
    <Panel hot={now} title={st === 'activa' ? 'Sesión en curso' : slot.date === today ? 'Entrenamiento de hoy' : now ? 'Entrenamiento pendiente' : 'Próximo entrenamiento'}>
      <h3 className="text-2xl">{day.name}</h3>
      <p className="text-dim">{fmtDay(slot.date)}{wait > 0 ? (wait === 1 ? ' (mañana)' : ` (en ${wait} días)`) : ''}</p>
      <p className="mt-2">{day.focus.map((m) => muscleLabel[m]).join(', ')}</p>
      <p className="num text-dim">{day.items.length} ejercicios · unos {dayMinutes(day, map)} min · Semana {slot.week}, {phaseLabel[phase.phase].toLowerCase()}</p>
      {wait > 0 && <p className="mt-2 text-dim">{sessions.some((x) => x.date === today && x.status !== 'activa') ? 'Ya has entrenado hoy. Ahora toca recuperar.' : 'Hoy es día de descanso. Recuperarte también hace avanzar el plan.'}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={`btn flex-1 ${now ? 'btn-main' : ''}`} disabled={busy} onClick={async () => { setBusy(true); const id = await attempt(() => startSession(program, slot)); setBusy(false); if (id) nav(`/sesion/${id}`) }}><Icon name="play" size={18} />{open ? 'Continuar' : now ? 'Empezar' : 'Adelantar sesión'}</button>
        <Link className="btn" to="/calendario">Mover</Link>
      </div>
      {left <= 6 && currentWeek(program, today) === program.weeks && <p className="mt-3 text-sm text-dim">El ciclo termina en {left} {left === 1 ? 'día' : 'días'}. Después harás tu evaluación mensual.</p>}
      {phase.phase === 'recuperacion' && <div className="mt-3"><Warn tone="arc">Semana de recuperación: menos series y carga a propósito. Cuenta igual para tu progreso.</Warn></div>}
    </Panel>
  )
}
