/** Calcula recompensas pendientes. Es idempotente: cada recompensa tiene una clave única. */
import type { Achievement, PersonalGoal, XpEvent } from '@hunter/core/domain/schemas'
import type { Snapshot } from '@hunter/core/stats/stats'
import { ordered, overview } from '@hunter/core/stats/stats'
import { doneSets, finished, performances } from '@hunter/core/adaptation/performance'
import { addDays } from '@hunter/core/lib/dates'
import { currentWeek } from '@hunter/core/training/schedule'
import { ACHIEVEMENTS, facts } from './achievements'
import { dailyMissions, monthlyMissions, weeklyMissions } from './missions'
import type { Env } from '@hunter/core/env'
import type { Rank } from './levels'

export const XP = { completada: 100, parcial: 50, recuperacion: 100, ciclo: 300, objetivo: 100, objetivoLibre: 25 }
export type Notice =
  | { kind: 'xp'; title: string; amount: number }
  | { kind: 'logro'; title: string; detail: string }
  | { kind: 'nivel'; level: number }
  | { kind: 'rango'; rank: Rank }

export function goalProgress(g: PersonalGoal, d: Snapshot): [number, number] {
  if (g.type === 'sesiones') return [d.sessions.filter((s) => finished(s) && s.startedAt >= g.createdAt).length, g.target ?? 1]
  if (g.type === 'peso' && g.exerciseId) return [Math.max(0, ...performances(g.exerciseId, d.sessions).map((p) => p.topKg)), g.target ?? 1]
  return [g.achievedAt ? 1 : 0, 1]
}

export function computeRewards(data: Snapshot, { today, now }: Pick<Env, 'today' | 'now'>): { events: XpEvent[]; achievements: Achievement[]; goals: PersonalGoal[]; notices: Notice[] } {
  const d = ordered(data)
  const before = overview(d, today)
  const have = new Set(d.xp.map((x) => x.id))
  const events: XpEvent[] = []
  const notices: Notice[] = []
  const give = (id: string, date: string, amount: number, kind: XpEvent['kind'], label: string) => {
    if (have.has(id)) return false
    have.add(id); events.push({ id, date, amount, kind, label, at: now })
    return true
  }

  // Una sola sesión recompensada por día: entrenar dos veces no acelera la progresión.
  for (const s of d.sessions.filter((x) => finished(x) && x.entries.some((e) => doneSets(e).length))) {
    const rested = s.phase === 'recuperacion'
    if (give(`s:${s.date}`, s.date, s.status === 'completada' ? (rested ? XP.recuperacion : XP.completada) : XP.parcial, 'sesion', `Entrenamiento: ${s.dayName}`))
      notices.push({ kind: 'xp', title: 'Entrenamiento registrado', amount: events.at(-1)!.amount })
  }
  const dates = new Set([today, ...d.sessions.filter((s) => s.date >= addDays(today, -7)).map((s) => s.date), ...d.checks.filter((c) => c.date >= addDays(today, -7)).map((c) => c.date)])
  const live = d.programs.filter((p) => p.status === 'activo' || p.status === 'archivado')
  const missions = [
    ...[...dates].flatMap((x) => dailyMissions(d, x).map((m) => ({ m, date: x }))),
    ...live.flatMap((p) => Array.from({ length: p.status === 'activo' ? currentWeek(p, today) : p.weeks }, (_, i) => weeklyMissions(d, p, i + 1)).flat().map((m) => ({ m, date: today }))),
    ...live.flatMap((p) => monthlyMissions(d, p).map((m) => ({ m, date: today }))),
  ]
  for (const { m, date } of missions) if (m.done && give(m.key, date, m.xp, 'mision', m.title)) notices.push({ kind: 'xp', title: m.title, amount: m.xp })
  for (const r of d.reports) if (r.compliance >= 0.5 && give(`c:${r.programId}`, today, XP.ciclo, 'ciclo', `Ciclo ${r.cycle} completado`)) notices.push({ kind: 'xp', title: `Ciclo ${r.cycle} completado`, amount: XP.ciclo })

  const goals: PersonalGoal[] = []
  for (const g of d.goals) {
    const [a, b] = goalProgress(g, d)
    if (a + 1e-6 < b) continue
    const done = g.achievedAt ? g : { ...g, achievedAt: now }
    if (!g.achievedAt) goals.push(done)
    const amount = g.type === 'libre' ? XP.objetivoLibre : XP.objetivo
    if (give(`g:${g.id}`, today, amount, 'objetivo', g.title)) notices.push({ kind: 'xp', title: `Objetivo: ${g.title}`, amount })
  }

  const achievements: Achievement[] = []
  const f = facts({ ...d, xp: [...d.xp, ...events] }, today)
  for (const a of ACHIEVEMENTS) {
    const [x, y] = a.progress(f)
    if (x >= y && !d.achievements.some((o) => o.id === a.id)) {
      achievements.push({ id: a.id, at: now })
      give(`a:${a.id}`, today, a.xp, 'logro', a.title)
      notices.push({ kind: 'logro', title: a.title, detail: a.detail })
    }
  }
  const after = overview({ ...d, xp: [...d.xp, ...events] }, today)
  if (after.level.level > before.level.level) notices.push({ kind: 'nivel', level: after.level.level })
  if (after.rank !== before.rank) notices.push({ kind: 'rango', rank: after.rank })
  return { events, achievements, goals, notices }
}
