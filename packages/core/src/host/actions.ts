/** Casos de uso para plataformas que no son JavaScript. Mismas reglas que la web; aquí solo se unen y se dice qué guardar. */
import type { Entry, Profile, Session, SetLog, Settings, TempStatus } from '@hunter/core/domain/schemas'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { clone } from '@hunter/core/env'
import { inventoryOf } from '@hunter/core/arsenal/inventory'
import { comparable, performances } from '@hunter/core/adaptation/performance'
import { fmtWeight, fromUnit } from '@hunter/core/lib/units'
import { computeRewards, type Notice } from '@hunter/core/rpg/rewards'
import { dailyMissions } from '@hunter/core/rpg/missions'
import * as Gyms from '@hunter/core/rules/gyms'
import { makeProfile, missionCheck } from '@hunter/core/rules/journal'
import * as Plan from '@hunter/core/rules/plan'
import * as Live from '@hunter/core/rules/session'
import { TABLES, makeBackup, parseBackup, type Backup } from '@hunter/core/transfer/backup'
import { merge } from '@hunter/core/transfer/merge'
import { asBackup, readPackage, writePackage, type Kind } from '@hunter/core/transfer/package'
import { reborn, type SyncState } from '@hunter/core/transfer/sync'
import { apply, dataOf, exercisesOf, find, inventory, settingsOf, snapshot, syncOf, world, type Changes, type Ctx, type Rec } from './state'
import { tipFor } from './views'

export interface Outcome { changes?: Changes; result?: unknown; notices?: string[] }

const noticeText = (n: Notice) => (n.kind === 'xp' ? `${n.title}: +${n.amount} XP` : n.kind === 'logro' ? `Logro: ${n.title}` : n.kind === 'nivel' ? `Has subido al nivel ${n.level}` : `Nuevo rango: ${n.rank}`)
/** Añade a los cambios las recompensas que provocan. */
function rewarded(c: Ctx, changes: Changes, result?: unknown): Outcome {
  const r = computeRewards(snapshot(apply(c.db, changes)), c.env)
  const put = { ...changes.put } as Record<string, Rec[]>
  for (const [t, list] of [['xp', r.events], ['achievements', r.achievements], ['goals', r.goals]] as [string, Rec[]][]) if (list.length) put[t] = [...(put[t] ?? []).filter((x) => !list.some((y) => y.id === x.id)), ...list]
  return { changes: { ...changes, put: put as Changes['put'] }, result, notices: r.notices.map(noticeText) }
}

// ── Sesión en curso
const live = (c: Ctx, id: string) => { const s = find(c.db.sessions, id, 'Esa sesión ya no existe.'); if (s.status !== 'activa') throw new Error('Esa sesión ya está terminada.'); return s }
const saveSession = (s: Session, result?: unknown): Outcome => ({ changes: { put: { sessions: [s] } }, result })
function onSession(c: Ctx, id: string, fn: (s: Session) => void): Outcome { const s = clone(live(c, id)); fn(s); s.updatedAt = c.env.now; return saveSession(s) }
const entryOf = (s: Session, id: string): Entry => find(s.entries, id, 'Ese ejercicio ya no está en la sesión.')
const setOf = (e: Entry, i: number): SetLog => { if (!e.sets[i]) throw new Error('Esa serie ya no existe.'); return e.sets[i] }
const exOf = (c: Ctx, id: string) => find(exercisesOf(c.db), id, 'Ese ejercicio ya no está en el catálogo.')

// ── Transferencia
/** Copia completa de lo que hay ahora, para poder volver atrás. */
const safety = (c: Ctx): Changes['put'] => ({ safety: [{ id: 'ultima', at: c.env.now, data: dataOf(c.db), sync: syncOf(c) }], undo: [{ id: 'ultima', at: c.env.now }] })
/** Volver a datos anteriores crea una identidad nueva: repetir contadores ya usados confundiría a otros equipos. */
const restored = (c: Ctx, b: Backup, sync: SyncState | undefined): Changes => {
  const me = syncOf(c), next = reborn(sync ?? { ...me, knows: {}, marks: [] }, c.env, c.os.name)
  return { clear: [...TABLES, 'tempStatus'], put: { ...b.data, sync: [{ ...next, id: 'me', name: me.name }] } }
}
const withGym = (d: Ctx['db'] | Backup['data'], own: Settings[]): Settings[] => {
  const s = { ...DEFAULT_SETTINGS, ...own[0] }
  return [d.gyms.some((g) => g.id === s.activeGymId) || !d.gyms.length ? s : { ...s, activeGymId: d.gyms[0].id }]
}

export const actions = {
  // ── Alta y plan
  setup: (c: Ctx, i: { profile: Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>; gymName: string; gear: string[] }): Outcome => {
    if (c.db.profile[0]) throw new Error('Ya hay un perfil en este teléfono.')
    const profile = makeProfile({ ...i.profile, alias: i.profile.alias.trim() }, undefined, c.env), gym = Gyms.firstGym(i.gymName, i.gear, profile.unit, c.env)
    const put = { profile: [profile], gyms: [gym], settings: [{ ...settingsOf(c.db), activeGymId: gym.id }] }
    const proposal = Plan.freshProposal(snapshot(apply(c.db, { put })), inventoryOf(gym), c.env)
    return { changes: { clear: ['gyms', 'programs'], put: { ...put, programs: [proposal] } } }
  },
  propose: (c: Ctx): Outcome => ({ changes: { remove: { programs: c.db.programs.filter((p) => p.status === 'propuesto').map((p) => p.id) }, put: { programs: [Plan.freshProposal(snapshot(c.db), inventory(c.db), c.env)] } } }),
  approve: (c: Ctx, i: { programId: string; startDate: string }) => rewarded(c, { put: { programs: Plan.approve(c.db.programs.find((p) => p.id === i.programId), c.db.programs, c.db.sessions, c.db.profile[0], i.startDate, c.env) } }),
  reject: (c: Ctx, i: { programId: string }): Outcome => ({ changes: { put: { programs: [Plan.reject(find(c.db.programs, i.programId, 'Esa propuesta ya no existe.'), c.env)] } } }),

  /** Confirma una tarea de hoy de las que se marcan a mano. */
  check: (c: Ctx, i: { missionId: string }): Outcome => {
    const m = dailyMissions(snapshot(c.db), c.env.today).find((x) => x.id === i.missionId)
    if (!m?.manual) throw new Error('Esa tarea no se puede marcar a mano.')
    return m.done ? {} : rewarded(c, { put: { checks: [missionCheck(m.id, c.env)] } })
  },

  // ── Sesión
  begin: (c: Ctx, i: { programId: string; slotId: string }): Outcome => {
    const p = find(c.db.programs, i.programId, 'Ese plan ya no existe.'), slot = find(p.schedule, i.slotId, 'Ese día ya no está en el plan.')
    const open = Live.existingSession(c.db.sessions, p, slot)
    if (open) return { result: { sessionId: open.id } }
    const s = Live.begin(p, slot, world(c))
    return saveSession(s, { sessionId: s.id })
  },
  /** Valores de una serie, en la unidad que se ve en pantalla. */
  set: (c: Ctx, i: { sessionId: string; entryId: string; set: number; weight?: number | null; reps?: number | null; rir?: number | null; rpe?: number | null; done?: false }) => onSession(c, i.sessionId, (s) => {
    const e = entryOf(s, i.entryId), x = setOf(e, i.set), unit = e.unit ?? c.db.profile[0].unit
    if (i.weight !== undefined) x.weightKg = i.weight == null ? null : fromUnit(i.weight, unit)
    if (i.reps !== undefined) x.reps = i.reps
    if (i.rir !== undefined) { if (i.rir == null) delete x.rir; else x.rir = i.rir }
    if (i.rpe !== undefined) { if (i.rpe == null) delete x.rpe; else x.rpe = i.rpe }
    if (i.done === false) x.done = false
  }),
  /** Da por hecha una serie con los valores visibles. Devuelve los segundos de descanso, 0 si no quedan series. */
  complete: (c: Ctx, i: { sessionId: string; entryId: string; set: number }): Outcome => {
    const s = clone(live(c, i.sessionId)), e = entryOf(s, i.entryId), ex = exercisesOf(c.db).find((x) => x.id === e.exerciseId)
    setOf(e, i.set)
    const last = performances(e.exerciseId, comparable(c.db.sessions, ex, s.gymId), ex).at(-1)
    const { weightKg, reps } = Live.setDefaults(e, i.set, ex, last), problem = Live.setProblem(ex, weightKg, reps)
    if (problem) throw new Error(problem)
    Live.completeSet(e.id, i.set, weightKg, reps)(s); s.updatedAt = c.env.now
    const more = e.sets.some((x) => !x.done) || s.entries.at(-1) !== e
    return saveSession(s, { rest: more ? e.target.restSec : 0 })
  },
  addSet: (c: Ctx, i: { sessionId: string; entryId: string }) => onSession(c, i.sessionId, Live.addSet(i.entryId)),
  removeSet: (c: Ctx, i: { sessionId: string; entryId: string }) => onSession(c, i.sessionId, Live.removeSet(i.entryId)),
  entry: (c: Ctx, i: { sessionId: string; entryId: string; discomfort?: Entry['discomfort']; notes?: string }) => onSession(c, i.sessionId, (s) => {
    const e = entryOf(s, i.entryId)
    if (i.discomfort) e.discomfort = i.discomfort
    if (i.notes !== undefined) e.notes = i.notes.slice(0, 1000)
  }),
  /** Acepta la carga sugerida en la sesión y en el plan. */
  useTip: (c: Ctx, i: { sessionId: string; entryId: string }): Outcome => {
    const s = clone(live(c, i.sessionId)), e = entryOf(s, i.entryId), found = tipFor(c, s, e)
    if (!found) throw new Error('Esa sugerencia ya no está disponible.')
    const { tip, program, day, item, ex } = found, unit = e.unit ?? c.db.profile[0].unit
    Live.retarget(e.id, tip.weightKg)(s); s.updatedAt = c.env.now
    return { changes: { put: { sessions: [s], programs: [Plan.updateItem(program, day.id, item.id, { weightKg: tip.weightKg, weightSource: 'sistema' }, `${ex.name}: aceptada la sugerencia de ${fmtWeight(tip.weightKg, unit)}.`, exercisesOf(c.db), c.env)] } } }
  },
  swap: (c: Ctx, i: { sessionId: string; entryId: string; exerciseId: string }): Outcome => {
    const r = Live.replaceEntry(live(c, i.sessionId), i.entryId, exOf(c, i.exerciseId), world(c))
    return saveSession(r.session, { index: r.session.entries.findIndex((e) => e.id === r.current) })
  },
  addExercise: (c: Ctx, i: { sessionId: string; exerciseId: string }): Outcome => { const s = Live.addEntry(live(c, i.sessionId), exOf(c, i.exerciseId), world(c)); return saveSession(s, { index: s.entries.length - 1 }) },
  temp: (c: Ctx, i: { itemId: string; status: TempStatus['status'] | null }): Outcome => ({
    changes: i.status ? { put: { tempStatus: [{ id: i.itemId, status: i.status, until: Gyms.tempUntil(i.status, c.env) }] } } : { remove: { tempStatus: [i.itemId] } },
  }),
  finish: (c: Ctx, i: { sessionId: string; recovery?: number | null; notes: string }): Outcome => {
    const s = live(c, i.sessionId), r = Live.finish(s, c.db.programs.find((p) => p.id === s.programId), { recovery: i.recovery ?? undefined, notes: i.notes.slice(0, 2000) }, exercisesOf(c.db), c.env)
    // «Ocupada» solo tiene sentido mientras dura el entrenamiento.
    return rewarded(c, { put: { sessions: [r.session], ...(r.program ? { programs: [r.program] } : {}) }, remove: { tempStatus: c.db.tempStatus.filter((t) => t.status === 'ocupada' || t.until < c.env.now).map((t) => t.id) } })
  },
  discard: (c: Ctx, i: { sessionId: string }): Outcome => ({ changes: { remove: { sessions: [live(c, i.sessionId).id] } } }),
  settings: (c: Ctx, i: { restSound?: boolean; restVibrate?: boolean; reduceMotion?: boolean }): Outcome => ({ changes: { put: { settings: [{ ...settingsOf(c.db), ...i }] } } }),

  // ── Transferencia
  renameDevice: (c: Ctx, i: { name: string }): Outcome => ({ changes: { put: { sync: [{ ...syncOf(c), name: i.name.trim().slice(0, 40) || c.os.device }] } } }),
  /** Deja los archivos en `os.files`; comprimirlos es cosa de la plataforma. */
  export: (c: Ctx, i: { kind: Kind; peerId?: string }): Outcome => {
    const me = syncOf(c), { id, name, ...state } = me, peer = i.peerId ? find(c.db.peers, i.peerId, 'Ese equipo ya no está en la lista.') : undefined
    const r = writePackage({ data: dataOf(c.db), state, kind: i.kind, device: { name, platform: c.os.name, appVersion: c.os.version }, env: c.env, peerKnows: peer?.knows, hash: c.os.sha256 })
    if (!r.records) throw new Error('No hay nada nuevo para ese equipo.')
    for (const [p, b] of Object.entries(r.files)) c.os.files!.put(p, b)
    const label = { respaldo: 'respaldo', transferencia: 'transferencia', incremental: 'novedades' }[i.kind]
    return { changes: { put: { sync: [{ ...r.state, id, name }] } }, result: { file: `hunter-${label}-${c.env.today}.hunter` } }
  },
  backupSaved: (c: Ctx): Outcome => ({ changes: { put: { settings: [{ ...settingsOf(c.db), lastBackupAt: c.env.now }] } } }),
  /** Lee lo que hay en `os.files`, o el texto de un respaldo .json. No cambia ningún dato. */
  open: (c: Ctx, i: { json?: string }): Outcome => {
    c.opened = {}
    if (i.json !== undefined) { c.opened = { backup: parseBackup(i.json, c.env) }; return {} }
    const f = c.os.files!, pkg = readPackage(Object.fromEntries(f.names().map((n) => [n, f.get(n)])), c.os.sha256)
    c.opened = { pkg, ...(pkg.manifest.kind === 'respaldo' ? { backup: parseBackup(JSON.stringify(asBackup(pkg)), c.env) } : {}) }
    return {}
  },
  close: (c: Ctx): Outcome => { c.opened = {}; return {} },
  merge: (c: Ctx, i: { answers: Record<string, string> }): Outcome => {
    const { pkg } = c.opened
    if (!pkg) throw new Error('Vuelve a abrir el archivo.')
    const me = syncOf(c), { id, name, ...state } = me, from = pkg.manifest.installation, out = merge({ data: dataOf(c.db), state }, pkg, i.answers, c.env)
    if (out.questions.some((q) => !q.options.some((o) => o.value === i.answers[q.id]))) throw new Error('Falta resolver algún conflicto.')
    const r = rewarded(c, {
      clear: [...TABLES], put: {
        ...out.data, settings: withGym(out.data, c.db.settings), sync: [{ ...out.state, id, name }],
        ...(c.db.profile.length && (out.lines.length || out.discarded.length) ? safety(c) : {}),
        ...(from.id !== out.state.me ? { peers: [{ id: from.id, name: from.name, platform: from.platform, knows: pkg.knows, at: c.env.now }] } : {}),
        conflicts: out.discarded.map((d) => ({ ...d, id: c.env.id('x-'), at: c.env.now })),
      },
    })
    c.opened = {}
    return { ...r, result: { lines: [...(out.lines.length ? out.lines : ['No había cambios']), ...out.notices] } }
  },
  /** Sustituye todo por un respaldo. Con marcas propias si el archivo las trae. */
  restore: (c: Ctx): Outcome => {
    const { backup: b, pkg } = c.opened
    if (!b) throw new Error('Vuelve a abrir el archivo.')
    const next = restored(c, b, pkg && { me: '', counter: 0, hunterId: pkg.manifest.hunterId, knows: pkg.knows, marks: pkg.marks })
    c.opened = {}
    return { changes: { ...next, put: { ...next.put, ...(c.db.profile.length ? safety(c) : {}) } }, result: { lines: ['Tus datos se han sustituido por los del respaldo'] } }
  },
  /** `copy` es el registro de `safety` que guarda la plataforma. */
  undo: (c: Ctx, i: { copy: { at: number; data: Backup['data']; sync: SyncState } | null }): Outcome => {
    if (!i.copy) throw new Error('No hay una copia anterior que recuperar.')
    const b = parseBackup(JSON.stringify(makeBackup(i.copy.data, c.env)), c.env), { id: _i, name: _n, ...sync } = i.copy.sync as SyncState & { id?: string; name?: string }
    const at = i.copy.at
    return { changes: { ...restored(c, b, sync), remove: { safety: ['ultima'], undo: ['ultima'], conflicts: c.db.conflicts.filter((x) => x.at >= at).map((x) => x.id) } } }
  },
} satisfies Record<string, (c: Ctx, i: never) => Outcome>
export type Action = keyof typeof actions
