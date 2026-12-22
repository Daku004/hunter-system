import type { PersonalRecord } from '@hunter/core/domain/schemas'
import { fmtWeight } from '@hunter/core/lib/units'
import { fmtDone } from '@hunter/core/training/load'
import { fmtShort } from '@hunter/core/lib/dates'
import { useData, useProfile } from './data'
import { Empty } from './kit'

export function RecordList({ list }: { list: PersonalRecord[] }) {
  const p = useProfile(), { map } = useData()
  if (!list.length) return <Empty>Los récords aparecen cuando superas tu primera sesión en un ejercicio.</Empty>
  return <ul className="divide-y divide-edge">{list.map((r, i) => { const ex = map.get(r.exerciseId), u = ex?.metric === 'segundos' ? 's' : 'reps'; return (
    <li key={i} className="flex justify-between gap-3 py-2.5"><span><b className="font-medium">{r.name}</b><span className="num block text-sm text-dim">{fmtShort(r.date)} · antes {r.kind === 'peso' ? fmtWeight(Number(r.previous), p.unit) : u === 's' ? fmtDone(Number(r.previous), ex) : `${r.previous} ${u}`}</span></span><span className="num text-right text-arc">{r.weightKg > 0 && `${fmtWeight(r.weightKg, p.unit, ex)}${ex?.loadType === 'asistida' ? ' de ayuda' : ''} × `}{u === 's' ? fmtDone(r.reps, ex) : `${r.reps} ${u}`}</span></li>) })}</ul>
}
