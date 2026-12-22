import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import type { Entry, Session, SetLog } from '@/domain/schemas'
import { muscleLabel, phaseLabel } from '@/domain/labels'
import { addEntry, discardSession, finishSession, patchEntry, replaceEntry, sessionStatus, updateItem } from '@/storage/actions'
import { attempt, say } from '@/rpg/notices'
import { comparable, doneSets, performances } from '@/adaptation/performance'
import { midCycleSuggestion } from '@/adaptation/ruleEngine'
import { gearFor, loadSpec, missingGear } from '@/arsenal/inventory'
import { SwapSheet } from '@/ui/SwapSheet'
import { fmtDone, fmtLoad, fmtReps, fmtRest } from '@/training/load'
import { displayValue, fmtWeight, fromUnit, needsWeight, toUnit } from '@/lib/units'
import { fmtShort } from '@/lib/dates'
import { useData, useInvNow, useProfile } from '@/ui/data'
import { Bar, Chips, Confirm, Icon, Modal, Warn } from '@/ui/kit'
import { ExerciseImage } from '@/ui/ExerciseImage'
import { ExercisePicker } from '@/ui/ExercisePicker'
import { Stepper } from '@/ui/Stepper'
import { mmss, useRest } from '@/ui/RestTimer'
import { primeAudio } from '@/ui/sound'

const firstOpen = (e: Entry) => { const i = e.sets.findIndex((s) => !s.done); return i < 0 ? e.sets.length - 1 : i }

/** Resuelve la sesión. Recién creada puede tardar un instante en llegar a los datos vivos. */
export function Workout() {
  const { id } = useParams(), d = useData(), s = d.sessions.find((x) => x.id === id)
  const [late, setLate] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLate(true), 1500); return () => clearTimeout(t) }, [id])
  if (!s) return late ? <Navigate to="/" replace /> : <p role="status" className="py-20 text-center text-dim">Abriendo sesión…</p>
  if (s.status !== 'activa') return <Navigate to={`/historial/sesion/${s.id}`} replace />
  return <Live key={s.id} s={s} />
}
function Live({ s }: { s: Session }) {
  const d = useData(), me = useProfile(), now = useInvNow(), nav = useNavigate(), rest = useRest(), id = s.id
  const [ei, setEi] = useState(() => Math.max(0, s.entries.findIndex((e) => e.sets.some((x) => !x.done))))
  const [si, setSi] = useState<number | null>(null)
  const [panel, setPanel] = useState<'info' | 'swap' | 'add' | 'finish' | 'discard' | 'list' | null>(null)
  const history = useMemo(() => d.sessions.filter((x) => x.id !== id && x.status !== 'activa'), [d.sessions, id])
  const e = s.entries[Math.min(ei, s.entries.length - 1)]
  if (!e) return <Navigate to="/" replace />
  const ex = d.map.get(e.exerciseId), spec = ex && loadSpec(ex, me.unit, d.inv)
  /** En sesión se usa la unidad que marca el equipo. */
  const p = { ...me, unit: e.unit ?? me.unit }, free = !!ex && !!gearFor(ex, now), cardio = ex?.loadType === 'cardio', help = ex?.loadType === 'asistida'
  const cur = Math.min(si ?? firstOpen(e), e.sets.length - 1), set = e.sets[cur]
  const perf = performances(e.exerciseId, comparable(history, ex, s.gymId), ex), last = perf.at(-1)
  const program = d.programs.find((x) => x.id === s.programId), day = program?.days.find((x) => x.id === s.dayId), item = day?.items.find((i) => i.id === e.itemId)
  const tip = item && !e.replacedId && s.phase !== 'recuperacion' && !doneSets(e).length && e.target.weightKg === item.weightKg ? midCycleSuggestion(item, ex, perf, me.unit, d.inv) : null
  const totalSets = s.entries.reduce((a, x) => a + x.sets.length, 0), doneCount = s.entries.reduce((a, x) => a + x.sets.filter((y) => y.done).length, 0)
  const secs = ex?.metric === 'segundos', needs = !!ex && needsWeight(ex)
  // Valores visibles antes de confirmar: última serie de hoy, última sesión u objetivo.
  const prev = e.sets.slice(0, cur).filter((x) => x.done).at(-1)
  const kg = set.weightKg ?? prev?.weightKg ?? (needs || help ? last?.topKg || null : null)
  const reps = set.reps ?? prev?.reps ?? last?.reps[cur] ?? e.target.repMax
  const patch = (o: Partial<SetLog>, i = cur) => attempt(() => patchEntry(s.id, e.id, (x) => { x.sets[i] = { ...x.sets[i], ...o } }))
  const step = Math.round(toUnit(spec?.step || 0, p.unit) * 100) / 100 || 1

  const complete = async () => {
    primeAudio()
    if (needs && !kg) return say('Indica el peso que has usado.', 'error')
    if (help && kg == null) return say('Indica la ayuda que marca la máquina. Si no usaste ninguna, pon 0.', 'error')
    if (!reps) return say(cardio ? 'Indica los minutos.' : secs ? 'Indica los segundos.' : 'Indica las repeticiones. Si no pudiste hacer ninguna, deja la serie sin completar.', 'error')
    await attempt(() => patchEntry(s.id, e.id, (x) => {
      x.sets[cur] = { ...x.sets[cur], weightKg: kg, reps, done: true }
      // El peso real pasa a las series siguientes que seguían con el valor recomendado.
      x.sets = x.sets.map((y, i) => (i > cur && !y.done && (y.weightKg == null || y.weightKg === x.target.weightKg) ? { ...y, weightKg: kg } : y))
    }))
    const more = e.sets.findIndex((x, i) => i !== cur && !x.done)
    setSi(more < 0 ? null : more)
    if (more >= 0 || ei < s.entries.length - 1) rest.start(e.target.restSec)
  }
  const go = (i: number) => { setEi(i); setSi(null); scrollTo(0, 0) }
  const allDone = e.sets.every((x) => x.done)

  return (
    <div className="mx-auto max-w-xl">
      <header className="flex items-center gap-2">
        <button className="btn btn-ghost -ml-2" aria-label="Salir sin terminar; se guarda" onClick={() => nav('/')}><Icon name="left" /></button>
        <button className="min-w-0 flex-1 text-left" onClick={() => setPanel('list')}><b className="block truncate font-display">{s.dayName}</b><span className="num text-sm text-dim">{phaseLabel[s.phase]} · {doneCount} de {totalSets} series</span></button>
        <button className="btn" onClick={() => setPanel('finish')}>Terminar</button>
      </header>
      <div className="mt-2"><Bar tone="good" value={doneCount} max={totalSets} label="Series completadas" /></div>

      <div className="relative mt-3"><button className="block w-full" onClick={() => setPanel('info')} aria-label="Ver técnica"><ExerciseImage ex={ex} mode="motion" className="mx-auto h-32 w-full sm:h-44" /></button><span className="tag absolute right-2 bottom-2 bg-void">Ver técnica</span></div>
      <div className="mt-3 flex items-start justify-between gap-2">
        <div><h1 className="text-xl">{ex?.name ?? 'Ejercicio'}</h1><p className="text-dim">{ex && muscleLabel[ex.primary]}{e.gear && ` · ${e.gear.map((g) => g.name).join(', ')}`}</p>{e.replacedId && <p className="text-sm text-dim">En lugar de {d.map.get(e.replacedId)?.name}</p>}</div>
        <button className={`btn ${e.discomfort === 'dolor' || !free ? 'btn-main' : ''}`} onClick={() => setPanel('swap')}><Icon name="swap" size={18} />Sustituir</button>
      </div>
      <dl className="num mt-2 grid grid-cols-2 gap-x-4 gap-y-1 border-y border-edge py-2">
        <div><dt className="inline text-dim">Objetivo: </dt><dd className="inline">{e.target.sets} × {fmtReps(e.target, ex)}</dd></div>
        <div><dt className="inline text-dim">{cardio ? 'Intensidad' : 'Peso'}: </dt><dd className="inline text-arc">{fmtLoad(e.target.weightKg, p.unit, ex)}</dd></div>
        <div><dt className="inline text-dim">Descanso: </dt><dd className="inline">{fmtRest(e.target.restSec)}</dd></div>
        {!cardio && <div><dt className="inline text-dim">Reserva: </dt><dd className="inline">RIR {e.target.rir}</dd></div>}
        <div className="col-span-2"><dt className="inline text-dim">Última vez: </dt><dd className="inline">{last ? `${last.topKg ? `${fmtWeight(last.topKg, p.unit, ex)} · ` : ''}${last.reps.map((r) => fmtDone(r, ex)).join(', ')} (${fmtShort(last.date)})` : 'sin registros'}</dd></div>
      </dl>
      {ex && !free && !allDone && <div className="mt-3"><Warn>{gearFor(ex, d.inv) ? 'Has marcado su equipo como ocupado o no disponible por ahora.' : `En «${d.inv.gymName}» falta: ${missingGear(ex, d.inv, d.gearMap).join(', ')}.`} Puedes sustituirlo o dejarlo para el final.</Warn></div>}
      {help && !doneSets(e).length && <div className="mt-3"><Warn tone="arc">En esta máquina el peso es ayuda: cuanto más pongas, más fácil será.</Warn></div>}
      {needs && e.target.weightKg == null && !doneSets(e).length && <div className="mt-3"><Warn tone="arc">Serie de calibración: empieza ligero y busca un peso con el que termines pudiendo hacer unas {e.target.rir} repeticiones más.</Warn></div>}
      {tip && item && day && program && <div className="mt-3"><Warn tone="arc">{tip.text}<button className="btn mt-2" onClick={() => attempt(async () => {
        await patchEntry(s.id, e.id, (x) => { x.target.weightKg = tip.weightKg; x.sets = x.sets.map((y) => (y.done ? y : { ...y, weightKg: tip.weightKg })) })
        await updateItem(program.id, day.id, item.id, { weightKg: tip.weightKg, weightSource: 'sistema' }, `${ex?.name}: aceptada la sugerencia de ${fmtWeight(tip.weightKg, p.unit)}.`)
      }, 'Carga actualizada')}>Usar {fmtWeight(tip.weightKg, p.unit)}</button></Warn></div>}
      {e.discomfort === 'dolor' && <div className="mt-3"><Warn tone="bad"><b>Detén este ejercicio.</b> No sigas con dolor. Prueba una alternativa que no moleste o pasa al siguiente. Si el dolor es fuerte o persiste, termina la sesión y consulta con un profesional sanitario.</Warn></div>}

      <ol className="mt-3 space-y-1.5" aria-label="Series">
        {e.sets.map((x, i) => (
          <li key={i}><button onClick={() => setSi(i)} aria-current={i === cur} className={`num flex min-h-12 w-full items-center gap-3 border px-3 text-left ${i === cur ? 'border-arc bg-[#12264a]' : 'border-edge bg-[#0a1122]'}`}>
            <span className={`grid size-6 place-items-center border ${x.done ? 'border-good bg-[#12382c] text-good' : 'border-edge'}`}>{x.done && <Icon name="check" size={16} />}</span>
            <span className="text-dim">Serie {i + 1}</span>
            <span className="ml-auto text-lg">{x.done ? `${x.weightKg ? `${fmtWeight(x.weightKg, p.unit)} × ` : ''}${fmtDone(x.reps ?? 0, ex)}` : <span className="text-dim">pendiente</span>}</span>
            {x.done && (x.rir != null || x.rpe != null) && <span className="text-sm text-dim">{x.rir != null ? `RIR ${x.rir}` : `RPE ${x.rpe}`}</span>}
          </button></li>))}
      </ol>
      <div className="mt-2 flex gap-2">
        <button className="btn btn-ghost" onClick={() => { void attempt(() => patchEntry(s.id, e.id, (x) => { x.sets.push({ weightKg: x.sets.at(-1)?.weightKg ?? null, reps: null, done: false }) })); setSi(e.sets.length) }}><Icon name="plus" size={18} />Serie</button>
        {e.sets.length > 1 && <button className="btn btn-ghost" disabled={e.sets.at(-1)!.done} onClick={() => { void attempt(() => patchEntry(s.id, e.id, (x) => { if (!x.sets.at(-1)!.done) x.sets.pop() })); setSi(null) }}><Icon name="minus" size={18} />Serie</button>}
      </div>

      <details className="mt-2 border-t border-edge pt-3">
        <summary className="min-h-10 font-medium">Molestias, esfuerzo y notas{(e.notes || e.discomfort !== 'ninguna') && <span className="text-arc"> (con datos)</span>}</summary>
        <div className="space-y-4 pt-2 pb-2">
          <div><p className="mb-2">¿Molestias en este ejercicio?</p><Chips label="Molestias" value={[e.discomfort]} onChange={([v]) => attempt(() => patchEntry(s.id, e.id, (x) => { x.discomfort = v }))} options={[{ value: 'ninguna', label: 'Ninguna' }, { value: 'leve', label: 'Leve' }, { value: 'dolor', label: 'Dolor' }] as const} /></div>
          <div><p className="mb-2">RPE de la serie {cur + 1} (esfuerzo de 1 a 10, alternativa al RIR)</p><select className="field max-w-40" aria-label="RPE" value={set.rpe ?? ''} onChange={(v) => patch({ rpe: v.target.value ? Number(v.target.value) : undefined })}><option value="">Sin indicar</option>{[5, 6, 7, 8, 9, 10].map((n) => <option key={n}>{n}</option>)}</select></div>
          <Note key={e.id} value={e.notes} label="Notas del ejercicio" onSave={(t) => patchEntry(s.id, e.id, (x) => { x.notes = t })} />
        </div>
      </details>

      <div className="h-72" />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-edge bg-[#0a1020] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl space-y-2.5 p-3">
          {rest.running && <div className="flex items-center gap-2" role="timer" aria-label="Descanso">
            <span className="num w-16 text-2xl font-bold text-arc">{mmss(rest.left)}</span><div className="flex-1"><Bar value={rest.left} max={rest.total} label="Descanso restante" /></div>
            <button className="btn px-3" onClick={() => rest.add(15)}>+15 s</button><button className="btn px-3" onClick={rest.stop}>Saltar</button></div>}
          <div className="flex gap-3">
            {ex?.loadType !== 'banda' && !cardio && <Stepper label={ex?.loadType === 'corporal' ? `Lastre (${p.unit})` : help ? `Ayuda (${p.unit})` : `Peso (${p.unit}${ex?.perHand ? ' por mano' : ''})`} step={step} max={p.unit === 'kg' ? 1000 : 2200} value={kg == null ? (needs || help ? null : 0) : displayValue(kg, p.unit)} onChange={(v) => patch({ weightKg: v == null ? null : fromUnit(v, p.unit) })} />}
            {cardio ? <Stepper label="Minutos" step={1} max={60} value={reps == null ? null : Math.round(reps / 6) / 10} onChange={(v) => patch({ reps: v == null ? null : Math.round(v * 60) })} /> : <Stepper integer label={secs ? 'Segundos' : 'Repeticiones'} step={secs ? 5 : 1} max={3600} value={reps} onChange={(v) => patch({ reps: v })} />}
          </div>
          {!cardio && <div className="flex items-center gap-1.5" role="group" aria-label="Repeticiones en reserva"><span className="w-12 text-sm text-dim">RIR</span>{[0, 1, 2, 3, 4].map((n) => <button key={n} aria-pressed={set.rir === n} className="chip num flex-1 justify-center px-0" onClick={() => patch({ rir: set.rir === n ? undefined : n })}>{n}{n === 4 && '+'}</button>)}</div>}
          <div className="flex gap-2">
            <button className="btn h-14 px-3" aria-label="Ejercicio anterior" disabled={ei === 0} onClick={() => go(ei - 1)}><Icon name="left" /></button>
            {set.done ? (allDone ? (ei < s.entries.length - 1 ? <button className="btn btn-main h-14 flex-1" onClick={() => go(ei + 1)}>Siguiente ejercicio</button> : <button className="btn btn-main h-14 flex-1" onClick={() => setPanel('finish')}>Terminar sesión</button>) : <button className="btn h-14 flex-1" onClick={() => setSi(null)}>Ir a la serie pendiente</button>)
              : <button className={`btn h-14 flex-1 text-lg ${e.discomfort === 'dolor' ? '' : 'btn-main'}`} onClick={complete}><Icon name="check" />Completar serie {cur + 1}</button>}
            {set.done && <button className="btn h-14 px-3" onClick={() => patch({ done: false })}>Deshacer</button>}
            <button className="btn h-14 px-3" aria-label="Ejercicio siguiente" disabled={ei >= s.entries.length - 1} onClick={() => go(ei + 1)}><Icon name="right" /></button>
          </div>
        </div>
      </div>

      <Modal open={panel === 'info'} onClose={() => setPanel(null)} title={ex?.name ?? ''}>{ex && <><ExerciseImage ex={ex} className="w-full" /><p className="mt-3 text-dim">{ex.description}</p><h3 className="mt-3">Ejecución</h3><ol className="mt-1 list-decimal space-y-1 pl-5">{ex.steps.map((x) => <li key={x}>{x}</li>)}</ol><h3 className="mt-3">Errores frecuentes</h3><ul className="mt-1 list-disc space-y-1 pl-5">{ex.mistakes.map((x) => <li key={x}>{x}</li>)}</ul></>}</Modal>
      {panel === 'swap' && ex && <SwapSheet entry={e} ex={ex} exclude={s.entries.map((x) => x.exerciseId)} onClose={() => setPanel(null)} onPick={async (n) => {
        const nid = await attempt(() => replaceEntry(s.id, e.id, n), `Sustituido por ${n.name}`)
        setSi(null); setPanel(null)
        if (nid && nid !== e.id) go(ei + 1)
      }} />}
      <Modal open={panel === 'add'} onClose={() => setPanel(null)} title="Añadir ejercicio a esta sesión" wide><ExercisePicker inv={now} exclude={s.entries.map((x) => x.exerciseId)} onPick={async (n) => { await attempt(() => addEntry(s.id, n)); setPanel(null); go(s.entries.length) }} /></Modal>
      <Modal open={panel === 'list'} onClose={() => setPanel(null)} title="Ejercicios de hoy">
        <ul className="space-y-1">{s.entries.map((x, i) => <li key={x.id}><button className={`flex w-full items-center gap-3 border p-1.5 text-left ${i === ei ? 'border-arc' : 'border-transparent hover:border-edge'}`} onClick={() => { go(i); setPanel(null) }}><ExerciseImage ex={d.map.get(x.exerciseId)} mode="thumb" className="size-12" /><span className="flex-1">{d.map.get(x.exerciseId)?.name}</span><span className={`num ${x.sets.every((y) => y.done) ? 'text-good' : 'text-dim'}`}>{x.sets.filter((y) => y.done).length} / {x.sets.length}</span></button></li>)}</ul>
        <div className="mt-4 flex flex-wrap gap-2"><button className="btn flex-1" onClick={() => setPanel('add')}><Icon name="plus" size={18} />Añadir ejercicio</button><button className="btn btn-bad flex-1" onClick={() => setPanel('discard')}>Descartar sesión</button></div>
      </Modal>
      {panel === 'finish' && <Finish partial={sessionStatus(s) === 'parcial'} missing={totalSets - doneCount} notes={s.notes} onClose={() => setPanel(null)} onDone={async (r, n) => { if (await attempt(async () => { await finishSession(s.id, { recovery: r, notes: n }); return true })) { rest.stop(); nav(`/historial/sesion/${s.id}`, { replace: true }) } }} />}
      <Confirm open={panel === 'discard'} title="Descartar sesión" body="Se borran las series de hoy y la sesión vuelve a quedar pendiente. No se puede deshacer." action="Descartar" danger onNo={() => setPanel(null)} onYes={async () => { await attempt(() => discardSession(s.id)); rest.stop(); nav('/') }} />
    </div>
  )
}
function Note({ value, label, onSave }: { value: string; label: string; onSave: (t: string) => Promise<unknown> }) {
  const [t, setT] = useState(value)
  return <label className="block"><span className="mb-1 block">{label}</span><textarea className="field" rows={2} maxLength={1000} value={t} onChange={(e) => { setT(e.target.value); void attempt(() => onSave(e.target.value)) }} /></label>
}
function Finish({ partial, missing, notes, onClose, onDone }: { partial: boolean; missing: number; notes: string; onClose: () => void; onDone: (r: number | undefined, n: string) => Promise<void> }) {
  const [r, setR] = useState<number | undefined>(), [n, setN] = useState(notes), [busy, setBusy] = useState(false)
  return (
    <Modal open onClose={onClose} title="Terminar sesión">
      <div className="space-y-4">
        {partial && <Warn>Quedan {missing} series sin hacer. Se guardará como sesión parcial, con todo lo que has registrado.</Warn>}
        <div><p className="mb-2">¿Cómo de recuperado has llegado hoy?</p><Chips label="Recuperación" value={r ? [r] : []} onChange={([v]) => setR(v)} options={[{ value: 1, label: '1 Agotado' }, { value: 2, label: '2 Cansado' }, { value: 3, label: '3 Normal' }, { value: 4, label: '4 Bien' }, { value: 5, label: '5 Al máximo' }]} /><p className="mt-1 text-sm text-dim">Opcional. Ayuda a detectar fatiga y a planificar descansos.</p></div>
        <label className="block"><span className="mb-1 block">Notas de la sesión</span><textarea className="field" rows={2} maxLength={2000} value={n} onChange={(e) => setN(e.target.value)} /></label>
        <button className="btn btn-main h-14 w-full" disabled={busy} onClick={async () => { setBusy(true); await onDone(r, n); setBusy(false) }}>Guardar y terminar</button>
      </div>
    </Modal>
  )
}
