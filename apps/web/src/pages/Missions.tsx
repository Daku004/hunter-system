import { useState } from 'react'
import { completeGoal, deleteGoal, saveGoal } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { activeMissions, type Mission } from '@hunter/core/rpg/missions'
import { ACHIEVEMENTS, facts } from '@hunter/core/rpg/achievements'
import { goalProgress } from '@hunter/core/rpg/rewards'
import { nextRank } from '@hunter/core/rpg/levels'
import { displayValue, fromUnit, needsWeight } from '@hunter/core/lib/units'
import { fmtShort, toISO } from '@hunter/core/lib/dates'
import { useData, useProfile } from '@/ui/data'
import { Bar, Chips, Empty, Field, Icon, Modal, Page, Panel, RankBadge } from '@/ui/kit'
import { MissionRow } from '@/ui/MissionRow'

export function Missions() {
  const d = useData(), p = useProfile(), { stats } = d
  const m = activeMissions(d, d.today), f = facts(d, d.today), next = nextRank({ level: stats.level.level, workouts: stats.workouts, cycles: stats.cycles, avgCompliance: stats.avgCompliance })
  const [add, setAdd] = useState(false)
  const block = (t: string, xs: Mission[]) => xs.length > 0 && <Panel title={t}><ul className="space-y-4">{xs.map((x) => <MissionRow key={x.key} m={x} />)}</ul></Panel>
  return (
    <Page title="Misiones y rango">
      <Panel hot>
        <div className="flex items-start gap-4"><RankBadge rank={stats.rank} size={76} /><div className="flex-1">
          {next ? <><h2 className="text-lg">Hacia el rango {next.rank}</h2><ul className="mt-2 space-y-2">{next.items.map((i) => <li key={i.label}><p className="num flex justify-between text-sm"><span>{i.label}</span><span className="text-dim">{Math.min(i.now, i.need)} / {i.need}</span></p><Bar value={i.now} max={i.need} label={i.label} tone={i.now >= i.need ? 'good' : 'arcane'} /></li>)}</ul></> : <h2 className="text-lg">Has alcanzado el rango máximo</h2>}
        </div></div>
        <p className="mt-3 text-sm text-dim">Los rangos y niveles son parte del juego. No evalúan tu capacidad física real.</p>
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {block('Misiones de hoy', m.daily)}{block('Misiones de la semana', m.weekly)}{block('Misiones del mes', m.monthly)}
        <Panel title="Objetivos personales" action={<button className="btn" onClick={() => setAdd(true)}><Icon name="plus" size={18} />Añadir</button>}>
          {!d.goals.length && <Empty>Define una meta propia, como un peso o un número de sesiones.</Empty>}
          <ul className="space-y-3">{[...d.goals].sort((a, b) => b.createdAt - a.createdAt).map((g) => { const [a, b] = goalProgress(g, d); const u = (v: number) => (g.type === 'peso' ? displayValue(v, p.unit) : v); return (
            <li key={g.id} className="flex items-center gap-2"><div className="min-w-0 flex-1"><p>{g.title}{g.achievedAt && <span className="ml-2 text-good">Conseguido</span>}</p>{g.type !== 'libre' && !g.achievedAt && <><Bar value={a} max={b} label={g.title} /><p className="num text-sm text-dim">{u(Math.min(a, b))} de {u(b)}{g.type === 'peso' ? ` ${p.unit}` : ' sesiones'}</p></>}</div>
              {g.type === 'libre' && !g.achievedAt && <button className="btn" onClick={() => attempt(() => completeGoal(g.id))}>Conseguido</button>}<button className="btn btn-ghost" aria-label={`Borrar ${g.title}`} onClick={() => attempt(() => deleteGoal(g.id))}><Icon name="trash" size={18} /></button></li>) })}</ul>
        </Panel>
      </div>
      <Panel title={`Logros (${d.achievements.length} de ${ACHIEVEMENTS.length})`}>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{ACHIEVEMENTS.map((a) => { const got = d.achievements.find((x) => x.id === a.id), [x, y] = a.progress(f); return (
          <li key={a.id} className={`flex gap-3 border p-3 ${got ? 'border-arcane bg-[#1a1740]' : 'border-edge'}`}><span className={got ? 'text-arcane' : 'text-[#4a5a86]'}><Icon name="trophy" size={28} /></span><div className="flex-1"><b className="font-display">{a.title}</b><p className="text-sm text-dim">{a.detail}</p>{got ? <p className="num text-sm text-arcane">{fmtShort(toISO(new Date(got.at)))} · {a.xp} XP</p> : y > 1 && <div className="mt-1"><Bar tone="arcane" value={x} max={y} label={a.title} /><p className="num text-sm text-dim">{x} / {y}</p></div>}</div></li>) })}</ul>
      </Panel>
      {add && <GoalForm onClose={() => setAdd(false)} />}
    </Page>
  )
}
function GoalForm({ onClose }: { onClose: () => void }) {
  const d = useData(), p = useProfile()
  const [type, setType] = useState<'peso' | 'sesiones' | 'libre'>('peso'), [ex, setEx] = useState(''), [n, setN] = useState(''), [t, setT] = useState('')
  const v = Number(n.replace(',', '.')), list = d.exercises.filter(needsWeight).sort((a, b) => a.name.localeCompare(b.name))
  const ok = type === 'libre' ? t.trim() : v > 0 && (type === 'sesiones' ? Number.isInteger(v) && v <= 1000 : ex && v <= 1000)
  const save = async () => {
    const title = type === 'libre' ? t.trim() : type === 'sesiones' ? `Completar ${v} entrenamientos desde hoy` : `${d.map.get(ex)!.name}: ${n} ${p.unit}`
    await attempt(() => saveGoal({ title, type, ...(type === 'peso' ? { exerciseId: ex, target: fromUnit(v, p.unit) } : type === 'sesiones' ? { target: v } : {}) }), 'Objetivo guardado'); onClose()
  }
  return (
    <Modal open onClose={onClose} title="Nuevo objetivo"><div className="space-y-4">
      <Chips label="Tipo" value={[type]} onChange={([x]) => setType(x)} options={[{ value: 'peso', label: 'Peso en un ejercicio' }, { value: 'sesiones', label: 'Número de sesiones' }, { value: 'libre', label: 'Otro' }] as const} />
      {type === 'peso' && <Field label="Ejercicio"><select className="field" value={ex} onChange={(e) => setEx(e.target.value)}><option value="">Elige uno</option>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
      {type === 'libre' ? <Field label="Objetivo" hint="Lo marcarás tú cuando lo consigas."><input className="field" maxLength={120} value={t} onChange={(e) => setT(e.target.value)} /></Field> : <Field label={type === 'peso' ? `Peso (${p.unit})` : 'Entrenamientos'} hint={type === 'peso' ? 'Se cumple con series normales, sin necesidad de probar tu máximo.' : undefined}><input className="field" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} /></Field>}
      <button className="btn btn-main w-full" disabled={!ok} onClick={save}>Guardar objetivo</button></div></Modal>
  )
}
