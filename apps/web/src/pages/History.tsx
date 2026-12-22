import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { SetLog } from '@hunter/core/domain/schemas'
import { phaseLabel } from '@hunter/core/domain/labels'
import { excludeSession, reviseSession } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { doneSets, entryVolume, finished } from '@hunter/core/adaptation/performance'
import { ACHIEVEMENTS } from '@hunter/core/rpg/achievements'
import { fmtDone, fmtLoad, fmtReps } from '@hunter/core/training/load'
import { displayValue, fmtWeight, fromUnit, toUnit } from '@hunter/core/lib/units'
import { fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { minutesOf } from '@hunter/core/stats/stats'
import { useData, useProfile } from '@/ui/data'
import { Chips, Empty, Icon, Page, Panel, Stat, Warn } from '@/ui/kit'
import { DayCard } from '@/ui/DayCard'
import { ExerciseImage } from '@/ui/ExerciseImage'
import { ExportPlan } from '@/ui/ExportPlan'
import { RecordList } from '@/ui/RecordList'

const TABS = [{ value: 'sesiones', label: 'Entrenamientos' }, { value: 'planes', label: 'Planes' }, { value: 'informes', label: 'Informes' }, { value: 'records', label: 'Récords' }, { value: 'logros', label: 'Logros' }] as const
export function History() {
  const d = useData(), [sp, setSp] = useSearchParams(), tab = sp.get('ver') ?? 'sesiones', [n, setN] = useState(30)
  const ses = d.sessions.filter((s) => s.status !== 'activa').sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)
  const plans = d.programs.filter((p) => p.status !== 'propuesto').sort((a, b) => b.createdAt - a.createdAt)
  const link = 'flex items-center justify-between gap-3 py-3 hover:text-arc'
  return (
    <Page title="Historial">
      <Chips label="Sección" value={[tab]} onChange={([v]) => setSp({ ver: v }, { replace: true })} options={TABS} />
      <Panel>
        {tab === 'sesiones' && (ses.length ? <><ul className="divide-y divide-edge">{ses.slice(0, n).map((s) => <li key={s.id}><Link className={link} to={`/historial/sesion/${s.id}`}><span><b className="font-medium">{s.dayName}</b><span className="block text-sm text-dim">{fmtDay(s.date)} · {s.entries.reduce((a, e) => a + doneSets(e).length, 0)} series · {Math.round(minutesOf(s))} min{s.status === 'parcial' && ' · Parcial'}{s.excluded && ' · Fuera de los cálculos'}</span></span><Icon name="right" /></Link></li>)}</ul>{ses.length > n && <button className="btn mt-3 w-full" onClick={() => setN(n + 30)}>Mostrar más</button>}</> : <Empty>Tus entrenamientos aparecerán aquí al terminarlos.</Empty>)}
        {tab === 'planes' && (plans.length ? <ul className="divide-y divide-edge">{plans.map((p) => <li key={p.id}><Link className={link} to={`/historial/plan/${p.id}`}><span><b className="font-medium">{p.name}</b><span className="block text-sm text-dim">Desde el {fmtShort(p.startDate)} · {{ activo: 'Activo', archivado: 'Terminado', rechazado: 'Rechazado', propuesto: 'Propuesto' }[p.status]}</span></span><Icon name="right" /></Link></li>)}</ul> : <Empty>Aún no has tenido planes.</Empty>)}
        {tab === 'informes' && (d.reports.length ? <ul className="divide-y divide-edge">{[...d.reports].sort((a, b) => b.createdAt - a.createdAt).map((r) => <li key={r.id}><Link className={link} to={`/informe/${r.id}`}><span><b className="font-medium">{r.programName}</b><span className="block text-sm text-dim">{fmtShort(r.from)} a {fmtShort(r.to)} · {Math.round(r.compliance * 100)} % de cumplimiento</span></span><Icon name="right" /></Link></li>)}</ul> : <Empty>El primer informe llegará con tu evaluación mensual.</Empty>)}
        {tab === 'records' && <RecordList list={d.stats.records} />}
        {tab === 'logros' && (d.achievements.length ? <ul className="divide-y divide-edge">{[...d.achievements].sort((a, b) => b.at - a.at).map((a) => { const x = ACHIEVEMENTS.find((y) => y.id === a.id); return x && <li key={a.id} className="flex items-center gap-3 py-3"><span className="text-arcane"><Icon name="trophy" size={26} /></span><span className="flex-1"><b className="font-medium">{x.title}</b><span className="block text-sm text-dim">{x.detail}</span></span><span className="num text-dim">{fmtShort(toISO(new Date(a.at)))}</span></li> })}</ul> : <Empty action={<Link className="btn" to="/misiones">Ver todos los logros</Link>}>Todavía no has desbloqueado logros.</Empty>)}
      </Panel>
    </Page>
  )
}

export function SessionPage() {
  const { id } = useParams(), d = useData(), p = useProfile(), nav = useNavigate(), [edit, setEdit] = useState(false)
  const s = d.sessions.find((x) => x.id === id)
  if (!s || s.status === 'activa') return <Page title="Entrenamiento"><Panel><Empty>No se encontró esta sesión.</Empty></Panel></Page>
  const vol = s.entries.reduce((a, e) => a + entryVolume(e, d.map.get(e.exerciseId)), 0), recs = d.stats.records.filter((r) => r.date === s.date && s.entries.some((e) => e.exerciseId === r.exerciseId))
  const twins = s.scheduledId ? d.sessions.filter((x) => x.id !== s.id && x.programId === s.programId && x.scheduledId === s.scheduledId && finished(x)).length : 0
  const xp = d.xp.filter((x) => x.date === s.date && x.kind !== 'logro').reduce((a, x) => a + x.amount, 0)
  const fix = (eid: string, i: number, o: Partial<SetLog>) => attempt(() => reviseSession(s.id, (x) => { const e = x.entries.find((y) => y.id === eid)!; e.sets[i] = { ...e.sets[i], ...o }; const y = e.sets[i]; if (!y.reps) y.done = false; else if ('reps' in o) y.done = true }))
  return (
    <Page title={s.dayName} sub={`${fmtDay(s.date)} · Semana ${s.week}, ${phaseLabel[s.phase].toLowerCase()} · ${s.status === 'completada' ? 'Completada' : 'Parcial'}${s.gymName ? ` · ${s.gymName}` : ''}`} action={<div className="flex gap-2"><button className="btn" onClick={() => setEdit(!edit)}>{edit ? 'Listo' : 'Corregir datos'}</button><button className="btn btn-main" onClick={() => nav('/')}>Inicio</button></div>}>
      <Panel hot><dl className="grid grid-cols-2 gap-4 sm:grid-cols-4"><Stat label="Series" value={s.entries.reduce((a, e) => a + doneSets(e).length, 0)} /><Stat label="Duración" value={`${Math.round(minutesOf(s))} min`} /><Stat label="Volumen" value={`${Math.round(toUnit(vol, p.unit)).toLocaleString('es')} ${p.unit}`} /><Stat label="XP del día" value={`+${xp}`} /></dl></Panel>
      {(s.excluded || twins > 0) && <Panel title={s.excluded ? 'Fuera de los cálculos' : 'Posible duplicado'}><p className="text-dim">{s.excluded ? 'Esta sesión se conserva, pero no cuenta en tu progreso ni en los informes.' : 'Hay otra sesión registrada para este mismo día del plan. Si es la misma, aparta una de los cálculos. No se borra.'}</p><button className="btn mt-3" onClick={() => attempt(() => excludeSession(s.id, !s.excluded))}>{s.excluded ? 'Volver a contarla' : 'Excluir de los cálculos'}</button></Panel>}
      {recs.length > 0 && <Panel title="Récords de esta sesión"><RecordList list={recs} /></Panel>}
      {edit && <Warn tone="arc">Los cambios se guardan al salir de cada casilla. Un valor de 0 repeticiones deja la serie sin completar.</Warn>}
      <div className="grid items-start gap-4 lg:grid-cols-2">{s.entries.map((e) => { const ex = d.map.get(e.exerciseId), u = e.unit ?? p.unit; return (
        <Panel key={e.id}><div className="flex items-center gap-3"><ExerciseImage ex={ex} mode="thumb" className="size-14" /><div><h3>{ex?.name ?? 'Ejercicio eliminado'}</h3><p className="num text-sm text-dim">Objetivo: {e.target.sets} × {fmtReps(e.target, ex)} · {fmtLoad(e.target.weightKg, u, ex)}</p>{e.gear && <p className="text-sm text-dim">Equipo: {e.gear.map((g) => g.name).join(', ')}</p>}{e.replacedId && <p className="text-sm text-dim">En lugar de {d.map.get(e.replacedId)?.name}</p>}</div></div>
          <table className="num mt-3 w-full text-left"><thead className="text-sm text-dim"><tr><th className="font-normal">Serie</th><th className="font-normal">Peso</th><th className="font-normal">Objetivo</th><th className="font-normal">Resultado</th></tr></thead><tbody>{e.sets.map((x, i) => (
            <tr key={i} className="border-t border-edge"><td className="py-1.5">{i + 1}</td>
              <td>{edit ? <input className="field w-20 py-1" inputMode="decimal" aria-label={`Peso serie ${i + 1}`} defaultValue={x.weightKg == null ? '' : displayValue(x.weightKg, u)} onBlur={(v) => { const n = Number(v.target.value.replace(',', '.')); if (v.target.value.trim() && n >= 0 && n <= 2200 && n !== (x.weightKg == null ? -1 : displayValue(x.weightKg, u))) fix(e.id, i, { weightKg: Math.min(1000, fromUnit(n, u)) }) }} /> : x.weightKg && x.done ? fmtWeight(x.weightKg, u) : '–'}</td>
              <td className="text-dim">{e.target.repMin}-{e.target.repMax}</td>
              <td>{edit ? <input className="field w-20 py-1" inputMode="numeric" aria-label={`Repeticiones serie ${i + 1}`} defaultValue={x.done ? (x.reps ?? '') : ''} onBlur={(v) => { const n = Number(v.target.value); if (v.target.value.trim() && Number.isInteger(n) && n >= 0 && n <= 3600 && (n !== x.reps || !x.done)) fix(e.id, i, { reps: n }) }} /> : x.done ? <>{fmtDone(x.reps ?? 0, ex)}{x.rir != null && <span className="text-sm text-dim"> RIR {x.rir}</span>}{x.rpe != null && <span className="text-sm text-dim"> RPE {x.rpe}</span>}</> : <span className="text-dim">sin hacer</span>}</td></tr>))}</tbody></table>
          {e.discomfort !== 'ninguna' && <p className="mt-2 text-warn">{e.discomfort === 'dolor' ? 'Dolor registrado' : 'Molestia leve registrada'}</p>}{e.notes && <p className="mt-2 text-dim">{e.notes}</p>}</Panel>) })}</div>
      {(s.notes || s.recovery) && <Panel title="Notas de la sesión">{s.recovery && <p>Recuperación: {s.recovery} de 5</p>}{s.notes && <p className="text-dim">{s.notes}</p>}</Panel>}
    </Page>
  )
}

export function ProgramPage() {
  const { id } = useParams(), d = useData(), p = d.programs.find((x) => x.id === id), r = d.reports.find((x) => x.programId === id)
  if (!p) return <Page title="Plan"><Panel><Empty>No se encontró este plan.</Empty></Panel></Page>
  const ses = d.sessions.filter((s) => s.programId === p.id && s.status !== 'activa').sort((a, b) => a.date.localeCompare(b.date))
  return (
    <Page title={p.name} sub={`${p.goalText}. Desde el ${fmtShort(p.startDate)}.`} action={<div className="flex gap-2">{r && <Link className="btn" to={`/informe/${r.id}`}>Ver informe</Link>}<ExportPlan program={p} /></div>}>
      <Panel title={`Sesiones registradas (${ses.length})`}>{ses.length ? <ul className="flex flex-wrap gap-2">{ses.map((s) => <li key={s.id}><Link className="chip" to={`/historial/sesion/${s.id}`}>{fmtShort(s.date)} · {s.dayName}</Link></li>)}</ul> : <p className="text-dim">Sin sesiones en este plan.</p>}</Panel>
      <div className="grid items-start gap-4 xl:grid-cols-2">{p.days.map((x) => <DayCard key={x.id} program={p} day={x} />)}</div>
    </Page>
  )
}
