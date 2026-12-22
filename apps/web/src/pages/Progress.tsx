import { useMemo, type ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar as RBar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { muscleLabel } from '@hunter/core/domain/labels'
import { comparable, machineBound, performances } from '@hunter/core/adaptation/performance'
import { weeklySeries } from '@hunter/core/stats/stats'
import { displayValue, fmtWeight, toUnit } from '@hunter/core/lib/units'
import { fmtShort } from '@hunter/core/lib/dates'
import { useData, useProfile } from '@/ui/data'
import { Bar, Empty, Page, Panel, Stat } from '@/ui/kit'
import { RecordList } from '@/ui/RecordList'

const axis = { stroke: '#a3b1d3', fontSize: 12, tickLine: false, axisLine: false } as const
const tip = { contentStyle: { background: '#141d36', border: '1px solid #38b6ff', borderRadius: 3, color: '#eef3ff' }, itemStyle: { color: '#eef3ff' }, labelStyle: { color: '#a3b1d3' } }
const nf = (v: unknown) => Number(v).toLocaleString('es', { maximumFractionDigits: 1 })
const Box = ({ title, children }: { title: string; children: ReactElement }) => <figure className="min-w-0"><figcaption className="mb-2 font-medium">{title}</figcaption><div className="h-44"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></figure>

export default function Progress() {
  const d = useData(), p = useProfile(), { stats: s, map } = d, [sp, setSp] = useSearchParams()
  const weeks = useMemo(() => weeklySeries(d.sessions, d.today).map((w) => ({ ...w, label: fmtShort(w.week) })), [d.sessions, d.today])
  const used = useMemo(() => { const c = new Map<string, number>(); for (const x of d.sessions) if (x.status !== 'activa') for (const e of x.entries) if (e.sets.some((y) => y.done)) c.set(e.exerciseId, (c.get(e.exerciseId) ?? 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id) }, [d.sessions])
  const asked = sp.get('ejercicio'), id = asked ?? used[0], ex = map.get(id ?? '')
  const data = useMemo(() => (id ? performances(id, comparable(d.sessions, map.get(id), d.gym?.id), map.get(id)) : []).map((x) => ({ date: fmtShort(x.date), peso: displayValue(x.topKg, p.unit), reps: x.reps.reduce((a, b) => a + b, 0), list: x.reps.join(', '), series: x.reps.length, volumen: Math.round(toUnit(x.volumeKg, p.unit)), rec: x.phase === 'recuperacion' })), [id, d.sessions, map, p.unit, d.gym?.id])
  const secs = ex?.metric === 'segundos', loaded = data.some((x) => x.peso > 0)
  const line = (k: 'peso' | 'reps' | 'series' | 'volumen', title: string, unit: string) => (
    <Box title={title}><LineChart data={data} margin={{ top: 8, right: 12, left: -12 }}><CartesianGrid stroke="#1c2848" vertical={false} /><XAxis dataKey="date" {...axis} minTickGap={24} /><YAxis {...axis} width={52} domain={k === 'peso' ? ['auto', 'auto'] : [0, 'auto']} allowDecimals={k === 'peso'} tickFormatter={nf} /><Tooltip {...tip} cursor={{ stroke: '#4a6bb8' }} formatter={(v) => [`${nf(v)} ${unit}`, title]} /><Line dataKey={k} stroke="#38b6ff" strokeWidth={2} dot={{ r: 4, fill: '#38b6ff', stroke: '#0c1324', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} /></LineChart></Box>)
  const h = Math.floor(s.minutes / 60)
  return (
    <Page title="Progreso" action={<Link className="btn" to="/historial">Historial</Link>}>
      <Panel hot><dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Nivel" value={s.level.level} sub={`Rango ${s.rank}`} /><Stat label="Experiencia" value={s.level.total.toLocaleString('es')} sub={`Faltan ${s.level.need - s.level.into} para subir`} />
        <Stat label="Entrenamientos" value={s.workouts} sub={`${s.monthWorkouts} ${s.monthWorkouts === 1 ? 'día' : 'días'} este mes`} /><Stat label="Tiempo total" value={h ? `${h} h ${s.minutes % 60} min` : `${s.minutes} min`} />
        <Stat label="Esta semana" value={s.weekPlanned ? `${Math.min(100, Math.round((s.weekDone / s.weekPlanned) * 100))} %` : '–'} sub={s.weekPlanned ? `${s.weekDone} de ${s.weekPlanned} sesiones` : 'Sin sesiones previstas'} /><Stat label="Semanas seguidas" value={s.streak} /><Stat label="Series hechas" value={s.sets.toLocaleString('es')} /><Stat label="Récords" value={s.records.length} />
      </dl></Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel>{s.workouts ? <Box title="Entrenamientos por semana"><BarChart data={weeks} margin={{ top: 8, right: 8, left: -24 }}><CartesianGrid stroke="#1c2848" vertical={false} /><XAxis dataKey="label" {...axis} minTickGap={12} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} cursor={{ fill: '#141d36' }} labelFormatter={(l) => `Semana del ${l}`} formatter={(v) => [nf(v), 'Entrenamientos']} /><RBar dataKey="count" fill="#38b6ff" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} /></BarChart></Box> : <Empty>Completa tu primera sesión para ver tu actividad.</Empty>}</Panel>
        <Panel title="Atributos"><ul className="space-y-3">{s.attributes.map((a) => <li key={a.key}><p className="num flex justify-between"><span className="font-medium">{a.label}</span><span>{a.value}</span></p><Bar tone="arcane" value={a.value} max={100} label={a.label} /><p className="mt-0.5 text-sm text-dim">{a.rule}</p></li>)}</ul><p className="mt-3 text-sm text-dim">Son estadísticas del juego, no mediciones fisiológicas.</p></Panel>
      </div>
      <Panel title="Evolución por ejercicio">
        {used.length || asked ? <>
          <select className="field max-w-md" aria-label="Ejercicio" value={id} onChange={(e) => setSp({ ejercicio: e.target.value }, { replace: true })}>{[...new Set([...(asked ? [asked] : []), ...used])].map((x) => <option key={x} value={x}>{map.get(x)?.name ?? x}</option>)}</select>
          {ex && <p className="mt-2 text-dim">{muscleLabel[ex.primary]}{ex.perHand && '. El peso es por mano; el volumen suma ambas.'}{d.gyms.length > 1 && machineBound(ex) && `. Solo se muestran registros de ${d.gym?.name}: los kilos de máquinas distintas no son comparables.`}</p>}
          {data.length ? <>
            <div className="mt-4 grid gap-6 md:grid-cols-2">{loaded && line('peso', ex?.loadType === 'asistida' ? `Ayuda usada (${p.unit}); menos es mejor` : `Peso máximo de la sesión (${p.unit})`, p.unit)}{line('reps', secs ? 'Segundos totales' : 'Repeticiones totales', secs ? 's' : 'reps')}{line('series', 'Series completadas', 'series')}{loaded && !secs && line('volumen', `Volumen (${p.unit})`, p.unit)}</div>
            {data.length === 1 && <p className="mt-3 text-dim">Con una segunda sesión empezarás a ver la tendencia.</p>}
            <details className="mt-4 border-t border-edge pt-3"><summary className="font-medium">Ver datos en tabla</summary><div className="overflow-x-auto"><table className="num mt-2 w-full min-w-md text-left"><thead className="text-sm text-dim"><tr><th className="font-normal">Fecha</th><th className="font-normal">Peso</th><th className="font-normal">{secs ? 'Segundos' : 'Repeticiones'}</th><th className="font-normal">Volumen</th></tr></thead><tbody>{[...data].reverse().map((x, i) => <tr key={i} className="border-t border-edge"><td className="py-1.5">{x.date}{x.rec && <span className="text-sm text-dim"> recuperación</span>}</td><td>{x.peso ? `${nf(x.peso)} ${p.unit}` : '–'}</td><td>{x.list}</td><td>{x.volumen ? nf(x.volumen) : '–'}</td></tr>)}</tbody></table></div></details>
            {s.records.some((r) => r.exerciseId === id && r.kind === 'peso') && ex?.loadType !== 'asistida' && !(machineBound(ex) && d.gyms.length > 1) && <p className="mt-3">Mejor marca: <b className="num text-arc">{fmtWeight(Math.max(...s.records.filter((r) => r.exerciseId === id).map((r) => r.weightKg)), p.unit, ex)}</b></p>}
          </> : <Empty>Aún no has registrado series de este ejercicio.</Empty>}
        </> : <Empty>Cuando registres series podrás seguir aquí el peso, las repeticiones y el volumen de cada ejercicio.</Empty>}
      </Panel>
      <Panel title="Récords personales"><RecordList list={s.records.slice(0, 10)} /></Panel>
    </Page>
  )
}
