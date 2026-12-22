import { Link, useParams } from 'react-router-dom'
import type { Analysis, Muscle } from '@hunter/core/domain/schemas'
import { muscleLabel } from '@hunter/core/domain/labels'
import { fmtWeight, toUnit } from '@hunter/core/lib/units'
import { fmtShort } from '@hunter/core/lib/dates'
import { useData, useProfile } from '@/ui/data'
import { Bar, Empty, Page, Panel, Stat, Warn } from '@/ui/kit'
import { RecordList } from '@/ui/RecordList'

const V: Record<Analysis['verdict'], [string, string]> = {
  'listo-para-subir': ['Listo para subir', 'good'], progresa: ['Progresa', 'good'], estable: ['Estable', 'dim'], estancado: ['Estancado', 'warn'], dificultad: ['Con dificultad', 'warn'], molestia: ['Molestia', 'bad'], 'datos-insuficientes': ['Faltan datos', 'dim'],
}
export function ReportPage() {
  const { id } = useParams(), d = useData(), p = useProfile(), r = d.reports.find((x) => x.id === id)
  if (!r) return <Page title="Informe"><Panel><Empty>No se encontró este informe.</Empty></Panel></Page>
  const muscles = (Object.entries(r.muscleSets) as [Muscle, number][]).sort((a, b) => b[1] - a[1]), top = muscles[0]?.[1] ?? 1
  const pending = d.proposal?.previousId === r.programId
  return (
    <Page title="Informe del ciclo" sub={`${r.programName}, del ${fmtShort(r.from)} al ${fmtShort(r.to)}`}>
      {pending && <Panel hot title="Tu próximo ciclo está preparado"><p className="text-dim">Revisa los cambios propuestos y sus motivos. Tú decides cuáles aplicar.</p><Link className="btn btn-main mt-3" to="/propuesta">Revisar propuesta</Link></Panel>}
      <Panel><dl className="grid grid-cols-2 gap-4 sm:grid-cols-4"><Stat label="Cumplimiento" value={`${Math.round(r.compliance * 100)} %`} /><Stat label="Sesiones" value={`${r.completed + r.partial} de ${r.planned}`} sub={[r.partial && `${r.partial} ${r.partial === 1 ? 'parcial' : 'parciales'}`, r.excused && `${r.excused} por salud`].filter(Boolean).join(', ') || undefined} /><Stat label="Tiempo" value={`${r.minutes} min`} /><Stat label="Volumen" value={`${Math.round(toUnit(r.volumeKg, p.unit)).toLocaleString('es')} ${p.unit}`} /></dl></Panel>
      {r.fatigue && <Warn><b>Señales de fatiga.</b> {r.fatigueReasons.join(' ')}</Warn>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Principales avances">{r.highlights.length ? <ul className="list-disc space-y-1.5 pl-5">{r.highlights.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-dim">Aún no hay avances medibles. Con más sesiones registradas aparecerán aquí.</p>}</Panel>
        <Panel title="Requieren atención">{r.attention.length ? <ul className="list-disc space-y-1.5 pl-5">{r.attention.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-dim">Ningún ejercicio necesita atención especial.</p>}</Panel>
        <Panel title="Recomendaciones"><ul className="list-disc space-y-1.5 pl-5">{r.recommendations.map((x) => <li key={x}>{x}</li>)}</ul></Panel>
        <Panel title="Series por grupo muscular">{muscles.length ? <ul className="space-y-2">{muscles.map(([m, n]) => <li key={m}><p className="num flex justify-between"><span>{muscleLabel[m]}</span><span>{n}</span></p><Bar value={n} max={top} label={muscleLabel[m]} /></li>)}</ul> : <p className="text-dim">Sin series registradas.</p>}</Panel>
      </div>
      <Panel title="Ejercicio por ejercicio"><div className="overflow-x-auto"><table className="w-full min-w-xl text-left"><thead className="text-sm text-dim"><tr><th className="py-1 font-normal">Ejercicio</th><th className="font-normal">Primera sesión</th><th className="font-normal">Última sesión</th><th className="font-normal">Valoración</th></tr></thead><tbody>{r.analyses.map((a) => { const cell = (w: number | null, x: number[]) => (x.length ? `${w ? `${fmtWeight(w, p.unit)} × ` : ''}${x.join(', ')}` : '–'); return (
        <tr key={a.exerciseId} className="border-t border-edge align-top"><td className="py-2 pr-3">{a.name}{a.comments.map((c, i) => <span key={i} className="block text-sm text-dim">«{c}»</span>)}</td><td className="num pr-3">{cell(a.firstWeightKg, a.firstReps)}</td><td className="num pr-3">{cell(a.lastWeightKg, a.lastReps)}</td><td style={{ color: `var(--color-${V[a.verdict][1]})` }}>{V[a.verdict][0]}</td></tr>) })}</tbody></table></div></Panel>
      <Panel title="Récords del ciclo"><RecordList list={r.records} /></Panel>
    </Page>
  )
}
