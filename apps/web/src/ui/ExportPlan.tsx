import { useState } from 'react'
import type { Program } from '@hunter/core/domain/schemas'
import { phaseLabel } from '@hunter/core/domain/labels'
import { currentWeek } from '@hunter/core/training/schedule'
import { attempt } from '@/ui/noticeQueue'
import { canShareFile, download } from '@/lib/files'
import type { PdfScope } from '@/pdf/exportPlan'
import { useData, useProfile } from './data'
import { Chips, Field, Icon, Modal } from './kit'

export function ExportPlan({ program }: { program: Program }) {
  const { exercises, stats, today, gyms } = useData(), profile = useProfile()
  const [open, setOpen] = useState(false), [kind, setKind] = useState<PdfScope['kind']>('completo'), [format, setFormat] = useState<'movil' | 'impresion'>('movil')
  const [week, setWeek] = useState(currentWeek(program, today)), [dayId, setDay] = useState(program.days[0]?.id), [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const change = (fn: () => void) => { fn(); setFile(null) }
  const make = () => attempt(async () => {
    setBusy(true)
    try {
      const { buildPlanPdf, pdfFileName } = await import('@/pdf/exportPlan')
      const scope: PdfScope = kind === 'completo' ? { kind } : kind === 'semana' ? { kind, week } : { kind, dayId: program.days.some((d) => d.id === dayId) ? dayId : program.days[0].id, week }
      const doc = buildPlanPdf({ program, profile, exercises, gym: gyms.find((g) => g.id === program.gymId), scope, format, level: stats.level.level, rank: stats.rank })
      const f = new File([doc.output('blob')], pdfFileName({ program, scope, format }), { type: 'application/pdf' })
      setFile(f)
      return f
    } finally { setBusy(false) }
  })
  const save = async () => { const f = file ?? (await make()); if (f) download(f, f.name) }
  const share = () => attempt(async () => { try { await navigator.share({ files: [file!], title: program.name }) } catch (e) { if ((e as Error).name !== 'AbortError') throw new Error('No se pudo compartir. Prueba a descargar el PDF.') } })
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Icon name="pdf" />Exportar plan</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Exportar plan a PDF">
        <div className="space-y-4">
          <div><p className="mb-2 font-medium">Contenido</p><Chips label="Contenido" value={[kind]} onChange={([v]) => change(() => setKind(v))} options={[{ value: 'completo', label: 'Mes completo' }, { value: 'semana', label: 'Una semana' }, { value: 'dia', label: 'Un día' }] as const} /></div>
          {kind !== 'completo' && <Field label="Semana"><select className="field" value={week} onChange={(e) => change(() => setWeek(Number(e.target.value)))}>{program.phases.map((p) => <option key={p.week} value={p.week}>Semana {p.week}: {phaseLabel[p.phase]}</option>)}</select></Field>}
          {kind === 'dia' && <Field label="Día"><select className="field" value={dayId} onChange={(e) => change(() => setDay(e.target.value))}>{program.days.map((d, i) => <option key={d.id} value={d.id}>Día {i + 1}: {d.name}</option>)}</select></Field>}
          <div><p className="mb-2 font-medium">Formato</p><Chips label="Formato" value={[format]} onChange={([v]) => change(() => setFormat(v))} options={[{ value: 'movil', label: 'Para el teléfono' }, { value: 'impresion', label: 'Para imprimir (A4)' }] as const} /></div>
          <p className="text-sm text-dim">Las imágenes van dentro del archivo: se abre sin conexión.</p>
          <div className="flex flex-wrap gap-2"><button className="btn btn-main flex-1" disabled={busy} onClick={save}><Icon name="pdf" />{busy ? 'Generando…' : 'Descargar PDF'}</button>
            {'share' in navigator && (file ? canShareFile(file) && <button className="btn flex-1" onClick={share}><Icon name="share" />Compartir</button> : <button className="btn flex-1" disabled={busy} onClick={make}>Preparar para compartir</button>)}</div>
        </div>
      </Modal>
    </>
  )
}
