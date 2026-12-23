/** Progreso, historial, misiones, objetivos, notas y perfil. */
import type { PersonalGoal, Profile, Session } from '@hunter/core/domain/schemas'
import { muscleLabel, phaseLabel, programLabel } from '@hunter/core/domain/labels'
import { comparable, doneSets, entryVolume, finished, machineBound, performances } from '@hunter/core/adaptation/performance'
import { cmp, fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { displayValue, fmtWeight, fromUnit, needsWeight, readNumber, toUnit, writeNumber } from '@hunter/core/lib/units'
import { ACHIEVEMENTS, facts } from '@hunter/core/rpg/achievements'
import { nextRank } from '@hunter/core/rpg/levels'
import { activeMissions } from '@hunter/core/rpg/missions'
import { goalProgress } from '@hunter/core/rpg/rewards'
import { fixSet, makeGoal, makeNote, makeProfile, readGoal } from '@hunter/core/rules/journal'
import { exclude, revise } from '@hunter/core/rules/session'
import { minutesOf, overview, weeklySeries } from '@hunter/core/stats/stats'
import { fmtDone, fmtLoad, fmtReps } from '@hunter/core/training/load'
import { byName, dayView, mapFor, missionView, plural, recordView, rewarded, when, whole, type Outcome } from './shared'
import { exercisesOf, find, inventory, snapshot, type Ctx } from './state'

const did = (s: Session) => s.entries.reduce((a, e) => a + doneSets(e).length, 0)
const dateOf = (ms: number) => fmtShort(toISO(new Date(ms)))
const closed = (c: Ctx, id: string) => { const s = find(c.db.sessions, id, 'Esa sesión ya no existe.'); if (s.status === 'activa') throw new Error('Esa sesión sigue en curso.'); return s }
type Row = { id: string; title: string; detail: string; value: string }

export const journeyViews = {
  progress: (c: Ctx) => {
    const { db } = c, { today } = c.env, s = overview(snapshot(db), today), map = mapFor(c), h = Math.floor(s.minutes / 60), used = new Map<string, number>()
    for (const x of db.sessions) if (finished(x)) for (const e of x.entries) if (doneSets(e).length) used.set(e.exerciseId, (used.get(e.exerciseId) ?? 0) + 1)
    return {
      stats: [
        ['Nivel', `${s.level.level}`, `Rango ${s.rank}`], ['Experiencia', whole(s.level.total), `Faltan ${s.level.need - s.level.into} para subir`], ['Entrenamientos', `${s.workouts}`, `${plural(s.monthWorkouts, 'día', 'días')} este mes`], ['Tiempo total', h ? `${h} h ${s.minutes % 60} min` : `${s.minutes} min`, ''],
        ['Esta semana', s.weekPlanned ? `${Math.min(100, Math.round((s.weekDone / s.weekPlanned) * 100))} %` : '–', s.weekPlanned ? `${s.weekDone} de ${s.weekPlanned} sesiones` : 'Sin sesiones previstas'], ['Semanas seguidas', `${s.streak}`, ''], ['Series hechas', whole(s.sets), ''], ['Récords', `${s.records.length}`, ''],
      ],
      weeks: s.workouts ? weeklySeries(db.sessions, today).map((w) => ({ label: fmtShort(w.week), value: w.count, text: `Semana del ${fmtShort(w.week)}: ${plural(w.count, 'entrenamiento', 'entrenamientos')}` })) : [],
      attributes: s.attributes.map((a) => ({ name: a.label, value: `${a.value}`, now: a.value, need: 100, detail: a.rule })),
      exercises: [...used].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, name: map.get(id)?.name ?? 'Ejercicio eliminado', detail: plural(n, 'sesión', 'sesiones') })), records: recordView(c, s.records.slice(0, 10)),
    }
  },
  /** Evolución de un ejercicio, sesión a sesión. */
  evolution: (c: Ctx, i: { exerciseId: string }) => {
    const { db } = c, ex = mapFor(c).get(i.exerciseId), { unit } = db.profile[0], inv = inventory(db), secs = ex?.metric === 'segundos', help = ex?.loadType === 'asistida', several = db.gyms.length > 1 && machineBound(ex)
    const list = performances(i.exerciseId, comparable(db.sessions, ex, inv.gymId), ex).map((x) => ({ date: fmtShort(x.date), kg: displayValue(x.topKg, unit), reps: x.reps.reduce((a, b) => a + b, 0), list: x.reps.join(', '), sets: x.reps.length, volume: Math.round(toUnit(x.volumeKg, unit)), rec: x.phase === 'recuperacion' }))
    const loaded = list.some((x) => x.kg > 0), n = (v: number) => writeNumber(Math.round(v * 10) / 10)
    const line = (title: string, u: string, get: (x: (typeof list)[0]) => number, zero = true) => ({ title, zero, points: list.map((x) => ({ label: x.date, value: get(x), text: `${n(get(x))} ${u}` })) })
    const best = overview(snapshot(db), c.env.today).records.filter((r) => r.exerciseId === i.exerciseId)
    return {
      name: ex?.name ?? 'Ejercicio eliminado', detail: ex ? `${muscleLabel[ex.primary]}.${ex.perHand ? ' El peso es por mano; el volumen suma ambas.' : ''}${several ? ` Solo se muestran registros de ${inv.gymName}: los kilos de máquinas distintas no son comparables.` : ''}` : '',
      charts: list.length ? [
        ...(loaded ? [line(help ? `Ayuda usada (${unit}); menos es mejor` : `Peso máximo de la sesión (${unit})`, unit, (x) => x.kg, false)] : []), line(secs ? 'Segundos totales' : 'Repeticiones totales', secs ? 's' : 'reps', (x) => x.reps), line('Series completadas', 'series', (x) => x.sets),
        ...(loaded && !secs ? [line(`Volumen (${unit})`, unit, (x) => x.volume)] : []),
      ] : [],
      note: !list.length ? 'Aún no has registrado series de este ejercicio.' : list.length === 1 ? 'Con una segunda sesión empezarás a ver la tendencia.' : '',
      rows: [...list].reverse().map((x) => ({ id: '', title: `${x.date}${x.rec ? ' · recuperación' : ''}`, detail: `${secs ? 'Segundos' : 'Repeticiones'}: ${x.list}${x.volume ? ` · Volumen: ${whole(x.volume)} ${unit}` : ''}`, value: x.kg ? `${n(x.kg)} ${unit}` : '' })),
      best: best.some((r) => r.kind === 'peso') && !help && !several ? fmtWeight(Math.max(...best.map((r) => r.weightKg)), unit, ex) : null,
    }
  },
  history: (c: Ctx, i: { tab: string }): { rows: Row[]; empty: string } => {
    const { db } = c
    if (i.tab === 'planes') return { empty: 'Aún no has tenido planes.', rows: db.programs.filter((p) => p.status !== 'propuesto').sort((a, b) => b.createdAt - a.createdAt).map((p) => ({ id: p.id, title: p.name, detail: `Desde el ${fmtShort(p.startDate)} · ${programLabel[p.status]}`, value: '' })) }
    if (i.tab === 'informes') return { empty: 'El primer informe llegará con tu evaluación mensual.', rows: [...db.reports].sort((a, b) => b.createdAt - a.createdAt).map((r) => ({ id: r.id, title: r.programName, detail: `${fmtShort(r.from)} a ${fmtShort(r.to)} · ${Math.round(r.compliance * 100)} % de cumplimiento`, value: '' })) }
    if (i.tab === 'records') return { empty: 'Los récords aparecen cuando superas tu primera sesión en un ejercicio.', rows: recordView(c, overview(snapshot(db), c.env.today).records).map((r) => ({ id: '', title: r.name, detail: r.detail, value: r.value })) }
    if (i.tab === 'logros') return { empty: 'Todavía no has desbloqueado logros.', rows: [...db.achievements].sort((a, b) => b.at - a.at).flatMap((a) => { const x = ACHIEVEMENTS.find((y) => y.id === a.id); return x ? [{ id: '', title: x.title, detail: x.detail, value: dateOf(a.at) }] : [] }) }
    return {
      empty: 'Tus entrenamientos aparecerán aquí al terminarlos.', rows: db.sessions.filter((s) => s.status !== 'activa').sort((a, b) => cmp(b.date, a.date) || b.startedAt - a.startedAt)
        .map((s) => ({ id: s.id, title: s.dayName, detail: `${fmtDay(s.date)} · ${plural(did(s), 'serie', 'series')} · ${Math.round(minutesOf(s))} min${s.status === 'parcial' ? ' · Parcial' : ''}${s.excluded ? ' · Fuera de los cálculos' : ''}`, value: '' })),
    }
  },
  /** Una sesión terminada, con sus valores para corregirla. */
  record: (c: Ctx, i: { sessionId: string }) => {
    const { db } = c, s = closed(c, i.sessionId), map = mapFor(c), { unit } = db.profile[0], volume = s.entries.reduce((a, e) => a + entryVolume(e, map.get(e.exerciseId)), 0)
    const twin = !!s.scheduledId && db.sessions.some((x) => x.id !== s.id && x.programId === s.programId && x.scheduledId === s.scheduledId && finished(x))
    return {
      id: s.id, title: s.dayName, sub: `${fmtDay(s.date)} · Semana ${s.week}, ${phaseLabel[s.phase].toLowerCase()} · ${s.status === 'completada' ? 'Completada' : 'Parcial'}${s.gymName ? ` · ${s.gymName}` : ''}`,
      stats: [['Series', `${did(s)}`, ''], ['Duración', `${Math.round(minutesOf(s))} min`, ''], ['Volumen', `${whole(toUnit(volume, unit))} ${unit}`, ''], ['XP del día', `+${db.xp.filter((x) => x.date === s.date && x.kind !== 'logro').reduce((a, x) => a + x.amount, 0)}`, '']],
      excluded: !!s.excluded, duplicate: s.excluded ? 'Esta sesión se conserva, pero no cuenta en tu progreso ni en los informes.' : twin ? 'Hay otra sesión registrada para este mismo día del plan. Si es la misma, aparta una de los cálculos. No se borra.' : null,
      records: recordView(c, overview(snapshot(db), c.env.today).records.filter((r) => r.date === s.date && s.entries.some((e) => e.exerciseId === r.exerciseId))),
      entries: s.entries.map((e) => {
        const ex = map.get(e.exerciseId), u = e.unit ?? unit
        return {
          id: e.id, exerciseId: e.exerciseId, name: ex?.name ?? 'Ejercicio eliminado', details: [`Objetivo: ${e.target.sets} × ${fmtReps(e.target, ex)} · ${fmtLoad(e.target.weightKg, u, ex)}`, e.gear?.length ? `Equipo: ${e.gear.map((g) => g.name).join(', ')}` : '', e.replacedId ? `En lugar de ${map.get(e.replacedId)?.name ?? 'otro ejercicio'}` : ''].filter(Boolean),
          warn: e.discomfort === 'dolor' ? 'Dolor registrado' : e.discomfort === 'leve' ? 'Molestia leve registrada' : '', notes: e.notes, weight: `Peso (${u})`, reps: ex?.metric === 'segundos' ? 'Segundos' : 'Repeticiones',
          sets: e.sets.map((x) => ({ text: x.done ? `${x.weightKg ? `${fmtWeight(x.weightKg, u)} × ` : ''}${fmtDone(x.reps ?? 0, ex)}` : 'sin hacer', extra: x.done ? (x.rir != null ? `RIR ${x.rir}` : x.rpe != null ? `RPE ${x.rpe}` : '') : '', done: x.done, weight: writeNumber(x.weightKg == null ? null : displayValue(x.weightKg, u)), reps: x.done ? `${x.reps ?? ''}` : '' })),
        }
      }),
      notes: [s.recovery ? `Recuperación: ${s.recovery} de 5` : '', s.notes].filter(Boolean),
    }
  },
  program: (c: Ctx, i: { programId: string }) => {
    const p = find(c.db.programs, i.programId, 'Ese plan ya no existe.')
    return {
      name: p.name, sub: `${p.goalText}. Desde el ${fmtShort(p.startDate)}.`, reportId: c.db.reports.find((r) => r.programId === p.id)?.id ?? null, days: p.days.map((d) => dayView(c, p, d)),
      sessions: c.db.sessions.filter((s) => s.programId === p.id && s.status !== 'activa').sort((a, b) => cmp(a.date, b.date)).map((s) => ({ id: s.id, name: `${fmtShort(s.date)} · ${s.dayName}` })),
    }
  },
  missions: (c: Ctx) => {
    const { db } = c, { today } = c.env, snap = snapshot(db), f = facts(snap, today), m = activeMissions(snap, today), up = nextRank({ level: f.level.level, workouts: f.workouts, cycles: f.cycles, avgCompliance: f.avgCompliance }), { unit } = db.profile[0]
    const block = (title: string, l: typeof m.daily) => ({ title, list: l.map((x) => missionView(c, x)) })
    return {
      rank: f.rank, next: up ? `Hacia el rango ${up.rank}` : 'Has alcanzado el rango máximo', needs: (up?.items ?? []).map((x) => ({ name: x.label, value: `${Math.min(x.now, x.need)} / ${x.need}`, now: x.now, need: x.need })),
      blocks: [block('Misiones de hoy', m.daily), block('Misiones de la semana', m.weekly), block('Misiones del mes', m.monthly)].filter((b) => b.list.length), unit,
      goals: [...db.goals].sort((a, b) => b.createdAt - a.createdAt).map((g) => { const [a, b] = goalProgress(g, snap), u = (v: number) => (g.type === 'peso' ? writeNumber(displayValue(v, unit)) : `${v}`); return { id: g.id, title: g.title, done: !!g.achievedAt, manual: g.type === 'libre' && !g.achievedAt, text: g.type === 'libre' || g.achievedAt ? '' : `${u(Math.min(a, b))} de ${u(b)} ${g.type === 'peso' ? unit : 'sesiones'}`, now: a, need: b } }),
      unlocked: `Logros (${db.achievements.length} de ${ACHIEVEMENTS.length})`,
      achievements: ACHIEVEMENTS.map((a) => { const got = db.achievements.find((x) => x.id === a.id), [x, y] = a.progress(f); return { title: a.title, detail: a.detail, done: !!got, text: got ? `${dateOf(got.at)} · ${a.xp} XP` : y > 1 ? `${x} / ${y}` : '', now: x, need: y } }),
      exercises: exercisesOf(db).filter(needsWeight).map((e) => ({ id: e.id, name: e.name, detail: muscleLabel[e.primary] })).sort(byName),
    }
  },
  notes: (c: Ctx) => [...c.db.notes].sort((a, b) => cmp(b.date, a.date) || b.at - a.at).map((n) => ({ id: n.id, date: fmtDay(n.date), text: n.text })),
  /** El perfil tal como se escribe en el alta, para editarlo. */
  profile: (c: Ctx) => {
    const p = find(c.db.profile, 'me', 'Primero configura tu perfil.')
    return {
      alias: p.alias, age: `${p.age}`, unit: p.unit, weight: writeNumber(p.bodyWeightKg == null ? null : displayValue(p.bodyWeightKg, p.unit)), height: `${p.heightCm ?? ''}`, sex: p.sex ?? '', level: p.experience, months: p.trainingMonths, structured: p.structuredBefore,
      goals: p.goals, muscles: p.priorityMuscles, days: p.trainingDays, minutes: p.sessionMinutes, limits: p.limitations, limitNotes: p.limitationNotes, avoid: p.avoidTags, avoidExercises: p.avoidExercises, preferExercises: p.preferExercises,
    }
  },
  /** Aviso para guardar un respaldo: con algo que perder y nada reciente. */
  backup: (c: Ctx) => {
    const at = c.db.settings[0]?.lastBackupAt, n = c.db.sessions.filter((s) => finished(s) && s.startedAt > (at ?? 0)).length
    return { last: at ? `Último respaldo: ${when(at)}.` : 'Todavía no has hecho ningún respaldo.', due: n >= 3 && (!at || c.env.now - at > 30 * 86400_000) }
  },
}

export const journeyActions = {
  /** Corrige una serie de una sesión terminada, con los valores tal como se escriben. */
  revise: (c: Ctx, i: { sessionId: string; entryId: string; set: number; weight: string; reps: string }): Outcome => {
    const s = closed(c, i.sessionId), e = find(s.entries, i.entryId, 'Ese ejercicio ya no está en la sesión.'), x = e.sets[i.set], unit = e.unit ?? c.db.profile[0].unit, w = readNumber(i.weight), reps = readNumber(i.reps)
    if (!x) throw new Error('Esa serie ya no existe.')
    if (w != null && !(w >= 0 && w <= 2200)) throw new Error('Revisa el peso.')
    if (reps != null && !(Number.isInteger(reps) && reps >= 0 && reps <= 3600)) throw new Error('Revisa las repeticiones: usa un número entero.')
    // Lo que no se ha tocado se deja como está: mostrarlo lo redondea.
    const same = w == null || w === (x.weightKg == null ? null : displayValue(x.weightKg, unit)), kept = reps == null || (x.done && reps === x.reps)
    if (same && kept) return {}
    return rewarded(c, { put: { sessions: [revise(s, c.env, (y) => { const f = y.entries.find((z) => z.id === e.id)!; f.sets[i.set] = fixSet(f.sets[i.set], { ...(same ? {} : { weightKg: Math.min(1000, fromUnit(w, unit)) }), ...(kept ? {} : { reps }) }) })] } })
  },
  exclude: (c: Ctx, i: { sessionId: string; excluded: boolean }): Outcome => rewarded(c, { put: { sessions: [exclude(closed(c, i.sessionId), i.excluded, c.env)] } }),
  saveGoal: (c: Ctx, i: { type: PersonalGoal['type']; text: string; exerciseId?: string }): Outcome => rewarded(c, { put: { goals: [makeGoal(readGoal(i.type, i.text, c.db.profile[0].unit, exercisesOf(c.db).find((e) => e.id === i.exerciseId)), c.env)] } }),
  completeGoal: (c: Ctx, i: { goalId: string }): Outcome => rewarded(c, { put: { goals: [{ ...find(c.db.goals, i.goalId, 'Ese objetivo ya no existe.'), achievedAt: c.env.now }] } }),
  deleteGoal: (_c: Ctx, i: { goalId: string }): Outcome => ({ changes: { remove: { goals: [i.goalId] } } }),
  saveNote: (c: Ctx, i: { text: string; noteId?: string }): Outcome => {
    const text = i.text.trim(), old = c.db.notes.find((n) => n.id === i.noteId)
    if (!text) throw new Error('Escribe algo en la nota.')
    return { changes: { put: { notes: [makeNote(text, c.env, old?.id, old?.date)] } } }
  },
  deleteNote: (_c: Ctx, i: { noteId: string }): Outcome => ({ changes: { remove: { notes: [i.noteId] } } }),
  /** Guarda el perfil sin tocar el plan. Devuelve si hay un plan en marcha al que aplicarlo. */
  saveProfile: (c: Ctx, i: { profile: Omit<Profile, 'id' | 'createdAt' | 'updatedAt'> }): Outcome => {
    const old = find(c.db.profile, 'me', 'Primero configura tu perfil.')
    return { changes: { put: { profile: [makeProfile({ ...i.profile, alias: i.profile.alias.trim(), equipment: old.equipment }, old, c.env)] } }, result: { active: c.db.programs.some((p) => p.status === 'activo') } }
  },
}
