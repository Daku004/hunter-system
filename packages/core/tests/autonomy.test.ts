/** Fase 5: el teléfono se basta solo. Alta, un ciclo entero, evaluación, plan siguiente y Arsenal, sin la web. */
import { expect, it } from 'vitest'
import { addDays } from '@hunter/core/lib/dates'
import { phone, signUp, train, type Any } from './phone'

/** Entrena cada día previsto hasta terminar el ciclo. */
const cycle = (p: ReturnType<typeof phone>, skip = 0) => {
  let left = skip
  for (const s of [...p.store.programs.find((x) => x.status === 'activo')!.schedule].sort((a, b) => (a.date < b.date ? -1 : 1))) { p.day(s.date); if (left-- > 0) p.act('skipSlot', { programId: p.store.programs.find((x) => x.status === 'activo')!.id, slotId: s.id, reason: 'otro' }); else train(p) }
}
const day0 = (p: Any, v = 'plan') => { const x = p.view(v); return { programId: x.id, dayId: x.days[0].id, itemId: x.days[0].items[0].id, day: x.days[0] } }

it('un ciclo entero solo con el móvil, y el siguiente llega a la web', () => {
  const p = phone(), pc = phone('PC'); signUp(p)
  expect(p.view('plan')).toMatchObject({ ended: false, reportId: null, week: '1', now: '1' })
  expect(p.view('plan', { week: 3 }).week).toBe('3')
  cycle(p, 1); p.restart(); p.valid()
  const { next } = p.view('home')
  expect(next).toMatchObject({ kind: 'finished', action: 'Hacer evaluación mensual', reportId: null })
  const { reportId, notices } = p.act('evaluate', { programId: next.programId })
  expect(notices.join()).toContain('Evaluación mensual')
  const r = p.view('report', { reportId })
  expect(r).toMatchObject({ pending: true }); expect(r.stats[1][1]).toBe(`${p.store.sessions.length} de ${p.store.programs[0].schedule.length}`)
  expect(r.analyses.length).toBeGreaterThan(3)
  // La propuesta trae cambios que se pueden aceptar o no, uno a uno.
  const v = p.view('proposal'), change = v.changes.find((x: Any) => !x.fixed)
  expect(v.reportId).toBe(reportId)
  if (change) {
    p.act('toggleChange', { programId: v.id, changeId: change.id, accepted: !change.accepted })
    expect(p.view('proposal').changes.find((x: Any) => x.id === change.id).accepted).toBe(!change.accepted)
  } else expect(v.keep.length).toBeGreaterThan(0)
  // Repetir la evaluación sustituye la propuesta, no la duplica.
  p.act('evaluate', { programId: next.programId })
  expect(p.store.programs.filter((x) => x.status === 'propuesto')).toHaveLength(1)
  const w = p.view('proposal')
  p.act('approve', { programId: w.id, startDate: w.start })
  expect(p.store.programs.map((x) => x.status).sort()).toEqual(['activo', 'archivado'])
  expect(p.view('home').next.kind).toBe('slot'); train(p); p.valid()
  expect(p.view('history', { tab: 'planes' }).rows).toHaveLength(2)
  expect(p.view('history', { tab: 'informes' }).rows[0].id).toBeTruthy()
  pc.day(p.clock.today); p.send(pc); pc.act('merge', { answers: {} }); pc.valid()
  expect(pc.store.reports).toEqual(p.store.reports); expect(pc.view('plan').name).toBe(p.view('plan').name); expect(pc.view('progress')).toEqual(p.view('progress'))
})
it('edita el plan con las mismas comprobaciones que la web', () => {
  const p = phone(); signUp(p)
  const at = day0(p), form = p.view('planItem', at).form
  expect(() => p.act('saveItem', { ...at, form: { ...form, sets: '11' } })).toThrow('de 1 a 10 series')
  expect(() => p.act('saveItem', { ...at, form: { ...form, repMin: '20', repMax: '8' } })).toThrow('no puede superar')
  expect(() => p.act('saveItem', { ...at, form: { ...form, weight: 'mucho' } })).toThrow('Revisa el peso')
  const before = JSON.stringify(p.store.programs)
  p.act('saveItem', { ...at, form }); expect(JSON.stringify(p.store.programs)).toBe(before)
  p.act('saveItem', { ...at, form: { ...form, sets: '4', weight: '22,5', note: 'Lento' } })
  const item = p.store.programs[0].days[0].items[0]
  expect(item).toMatchObject({ sets: 4, weightKg: 22.5, weightSource: 'manual', note: 'Lento' })
  expect(p.view('plan').edits[0]).toMatchObject({ detail: expect.stringContaining('Por ti'), title: expect.stringContaining('series') })
  p.act('moveItem', { ...at, dir: 1 }); expect(p.view('plan').days[0].items[1].id).toBe(at.itemId)
  expect(p.view('planItem', at).first).toBe(false)
  const pick = p.view('pick', at), fits = pick.list.find((x: Any) => !x.warn), n = at.day.items.length
  expect(pick.list.some((x: Any) => x.warn.startsWith('Falta:'))).toBe(true)
  p.act('putItem', { programId: at.programId, dayId: at.dayId, exerciseId: fits.id }); expect(p.view('plan').days[0].items).toHaveLength(n + 1)
  expect(() => p.act('putItem', { programId: at.programId, dayId: at.dayId, exerciseId: fits.id })).toThrow('ya está en este día')
  const other = p.view('pick', at).suggested[0]
  p.act('putItem', { ...at, exerciseId: other.id }); expect(p.view('plan').days[0].items[1]).toMatchObject({ exerciseId: other.id })
  expect(p.view('planItem', at)).toBeNull()
  for (;;) { const d = day0(p); if (d.day.items.length === 1) { expect(() => p.act('removeItem', d)).toThrow('sin ejercicios'); break } p.act('removeItem', d) }
  p.valid()
})
it('el calendario mueve, omite y recupera sesiones', () => {
  const p = phone(); signUp(p)
  const cells = () => p.view('calendar').cells as Any[], slot = (iso: string) => cells().find((x) => x.iso === iso).items[0]
  const c = p.view('calendar'); expect(c.title).toBe('Enero 2026'); expect(c.cells.length % 7).toBe(0); expect(c.prev).toBe('2025-12-01')
  const s = slot('2026-01-05'); expect(s).toMatchObject({ state: 'hoy', start: true })
  expect(() => p.act('moveSlot', { ...s, date: '2026-01-04' })).toThrow('entre hoy y el final')
  p.act('moveSlot', { ...s, date: '2026-01-06' }); expect(slot('2026-01-06').slotId).toBe(s.slotId)
  p.act('skipSlot', { ...s, reason: 'salud' }); expect(slot('2026-01-06')).toMatchObject({ state: 'omitida', start: false, recover: true, label: 'Omitida por salud o recuperación' })
  p.act('skipSlot', s); expect(slot('2026-01-06').start).toBe(true)
  p.day('2026-01-07'); const { sessionId } = train(p)
  expect(() => p.act('skipSlot', { ...p.store.sessions[0], slotId: p.store.sessions[0].scheduledId, reason: 'otro' })).toThrow('ya está hecha')
  expect(cells().flatMap((x) => x.items).some((x) => x.sessionId === sessionId)).toBe(true)
  const n = p.view('calendar').week.count
  p.act('weekdays', { days: [1, 3, 5, 6].slice(0, n) })
  const p0 = p.store.programs[0]; expect(new Set(p0.schedule.filter((x) => x.date > '2026-01-14').map((x) => (new Date(`${x.date}T12:00`).getDay() + 6) % 7))).toEqual(new Set([1, 3, 5, 6].slice(0, n)))
  p.valid()
})
it('progreso, corrección de una sesión y duplicados', () => {
  const p = phone(); signUp(p)
  expect(p.view('progress')).toMatchObject({ weeks: [], exercises: [] })
  const { sessionId } = train(p); p.day('2026-01-07'); train(p); p.day('2026-01-12'); train(p)
  const v = p.view('progress'); expect(v.weeks).toHaveLength(8); expect(v.weeks.at(-1).value).toBe(1); expect(v.weeks.at(-2).value).toBe(2)
  const e = p.view('evolution', { exerciseId: v.exercises[0].id }); expect(e.charts.length).toBeGreaterThan(1); expect(e.rows.length).toBe(e.charts[0].points.length)
  const r = p.view('record', { sessionId }), entry = r.entries[0], fix = (weight: string, reps: string) => p.act('revise', { sessionId, entryId: entry.id, set: 0, weight, reps })
  const first = () => p.store.sessions.find((s) => s.id === sessionId)!.entries[0].sets[0]
  const same = JSON.stringify(p.store.sessions); fix(entry.sets[0].weight, entry.sets[0].reps); expect(JSON.stringify(p.store.sessions)).toBe(same)
  fix('30', '7'); expect(first()).toMatchObject({ weightKg: 30, reps: 7, done: true })
  fix('', '0'); expect(first()).toMatchObject({ weightKg: 30, done: false })
  expect(() => fix('', '1,5')).toThrow('número entero')
  p.act('exclude', { sessionId, excluded: true }); expect(p.view('record', { sessionId }).duplicate).toContain('se conserva')
  expect(p.view('progress').stats[2][1]).toBe('2'); p.act('exclude', { sessionId, excluded: false }); expect(p.view('progress').stats[2][1]).toBe('3')
  p.valid()
})
it('misiones, objetivos, notas, perfil, recordatorios y borrado con vuelta atrás', () => {
  const p = phone(); signUp(p)
  expect(p.view('missions').blocks.map((b: Any) => b.list.length)).toEqual([4, 4, 4])
  expect(() => p.act('saveGoal', { type: 'peso', text: '40' })).toThrow('Elige un ejercicio')
  expect(() => p.act('saveGoal', { type: 'sesiones', text: '2,5' })).toThrow('número entero')
  p.act('saveGoal', { type: 'sesiones', text: '1' }); p.act('saveGoal', { type: 'libre', text: ' Dormir mejor ' })
  expect(train(p).notices.join()).toContain('Objetivo: Completar 1 entrenamientos')
  const free = p.view('missions').goals.find((g: Any) => g.manual)
  expect(p.act('completeGoal', { goalId: free.id }).notices.join()).toContain('Dormir mejor'); p.act('deleteGoal', { goalId: free.id }); expect(p.view('missions').goals).toHaveLength(1)
  p.act('saveNote', { text: 'Bien' }); const [note] = p.view('notes'); p.day('2026-01-06'); p.act('saveNote', { text: 'Muy bien', noteId: note.id }); expect(p.view('notes')).toEqual([{ ...note, text: 'Muy bien' }]); p.act('deleteNote', { noteId: note.id }); expect(p.view('notes')).toEqual([])
  const old = p.store.profile[0], plan = JSON.stringify(p.store.programs)
  expect(p.act('saveProfile', { profile: { ...old, id: undefined, createdAt: undefined, updatedAt: undefined, alias: 'Otro', trainingDays: [0, 1, 2, 3, 4] } }).active).toBe(true)
  expect(p.view('profile')).toMatchObject({ alias: 'Otro', days: [0, 1, 2, 3, 4] }); expect(p.store.profile[0].createdAt).toBe(old.createdAt); expect(JSON.stringify(p.store.programs)).toBe(plan)
  expect(p.view('reminders')).toBeNull(); p.act('settings', { reminders: true, reminderTime: '07:30' })
  const r = p.view('reminders'); expect(r.time).toBe('07:30'); expect(r.days).toHaveLength(3); expect(r.days[0].date > '2026-01-05').toBe(true)
  expect(p.view('home').backup).toBeNull(); for (const d of ['2026-01-07', '2026-01-09']) { p.day(d); train(p) }
  expect(p.view('home').backup).toContain('Todavía no'); p.act('backupSaved'); expect(p.view('home').backup).toBeNull()
  p.valid(); const n = p.store.sessions.length
  p.act('wipe'); p.restart(); expect(p.view('boot').profile).toBe(false); expect(p.store.sessions).toEqual([]); p.valid()
  p.undo(); p.restart(); expect(p.store.sessions).toHaveLength(n); p.valid()
})
it('el Arsenal cambia el inventario y nunca el historial', () => {
  const p = phone(); signUp(p); train(p)
  const history = JSON.stringify([p.store.sessions, p.store.programs])
  p.act('createGym', { name: 'Hotel' }); expect(p.view('arsenal')).toMatchObject({ name: 'Hotel', items: [], canDelete: true }); expect(p.view('arsenal').fit.tone).toBe('warn')
  expect(() => p.act('createGym', { name: 'casa' })).toThrow('Ya tienes un gimnasio')
  p.act('addGear', { ids: ['leg-press', 'mancuernas'] }); const item = p.view('arsenal').items.find((x: Any) => x.name === 'Prensa de piernas')
  const v = p.view('gearForm', { itemId: item.id }); expect(v.custom).toBe(false); expect(v.uses.length).toBeGreaterThan(0)
  const put = (load: Any, o = {}) => p.act('saveGear', { itemId: item.id, form: { ...v.form, load, ...o } })
  expect(() => put({ min: '50', max: '20', step: '5' })).toThrow('mínimo'); expect(() => put({ min: '', max: '', step: '0' })).toThrow('mayor que 0')
  put({ min: '20', max: '180', step: '7,5' }, { notes: 'Asiento 4' }); expect(p.view('arsenal').items.find((x: Any) => x.id === item.id).detail).toBe('Placas integradas · saltos de 7,5 kg · de 20 kg a 180 kg')
  p.act('temp', { itemId: item.id, status: 'ocupada' }); expect(p.view('arsenal').items.find((x: Any) => x.id === item.id).label).toBe('Ocupada (hoy)')
  p.act('duplicateGear', { itemId: item.id }); expect(p.view('arsenal').items).toHaveLength(3); p.act('removeGear', { itemId: item.id }); expect(p.view('gearForm', { itemId: item.id })).toBeNull()
  // Equipo propio y un ejercicio que lo necesita.
  const blank = p.view('gearForm').form; expect(() => p.act('saveCustomGear', { form: blank })).toThrow('nombre')
  p.act('saveCustomGear', { form: { ...blank, name: 'Piedra' } }); const mine = p.view('gearCatalog').items.find((x: Any) => x.custom)
  expect(mine.detail).toBe('Propio · ya tienes 1')
  const f = p.view('exerciseForm').form, { exerciseId } = p.act('saveExercise', { form: { ...f, name: 'Cargar la piedra', needs: [[mine.id]], steps: 'Agáchate\n\nLevanta', stress: ['lumbar'] } })
  expect(p.view('exercisePage', { exerciseId })).toMatchObject({ custom: true, steps: ['Agáchate', 'Levanta'] }); expect(p.view('exercises').list.find((x: Any) => x.id === exerciseId).fits).toBe(true)
  expect(() => p.act('deleteCustomGear', { gearId: mine.id })).toThrow('necesita este equipo')
  p.act('deleteExercise', { exerciseId }); p.act('deleteCustomGear', { gearId: mine.id }); expect(p.store.customExercises).toEqual([])
  p.act('duplicateGym'); p.act('renameGym', { name: 'Viaje' }); expect(p.view('arsenal').gyms.map((g: Any) => g.name)).toEqual(['Casa', 'Viaje', 'Hotel (copia)'])
  p.act('deleteGym'); expect(p.view('arsenal').name).toBe('Casa')
  expect(JSON.stringify([p.store.sessions, p.store.programs])).toBe(history)
  expect(p.view('exercises').list.length).toBeGreaterThan(50); expect(p.view('exercisePage', { exerciseId: 'prensa' }).facts.length).toBeGreaterThan(6)
  p.valid()
})
it('con otro plan ya terminado no se edita nada', () => {
  const p = phone(); signUp(p); const at = day0(p)
  p.act('propose'); const v = p.view('proposal'); p.act('approve', { programId: v.id, startDate: addDays(v.start, 1) })
  expect(() => p.act('removeItem', at)).toThrow('ya ha terminado')
})
