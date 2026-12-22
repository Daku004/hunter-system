/** Niveles y rangos. Son mecánicas de juego: no miden la capacidad física. */
export const xpToNext = (level: number) => 100 + 60 * (level - 1)

export function levelFromXp(total: number) {
  let level = 1, rest = total
  while (rest >= xpToNext(level)) { rest -= xpToNext(level); level++ }
  return { level, into: rest, need: xpToNext(level), total }
}

export const RANKS = ['E', 'D', 'C', 'B', 'A', 'S'] as const
export type Rank = (typeof RANKS)[number]
export interface RankInput { level: number; workouts: number; cycles: number; avgCompliance: number }
export const RANK_REQ: Record<Exclude<Rank, 'E'>, { level: number; workouts: number; cycles: number; compliance: number }> = {
  D: { level: 5, workouts: 8, cycles: 0, compliance: 0 },
  C: { level: 12, workouts: 20, cycles: 1, compliance: 0.6 },
  B: { level: 22, workouts: 50, cycles: 3, compliance: 0.65 },
  A: { level: 35, workouts: 100, cycles: 6, compliance: 0.7 },
  S: { level: 50, workouts: 180, cycles: 12, compliance: 0.8 },
}
const meets = (i: RankInput, r: Exclude<Rank, 'E'>) => {
  const q = RANK_REQ[r]
  return i.level >= q.level && i.workouts >= q.workouts && i.cycles >= q.cycles && i.avgCompliance >= q.compliance
}
export function rankFor(i: RankInput): Rank {
  let out: Rank = 'E'
  for (const r of ['D', 'C', 'B', 'A', 'S'] as const) { if (!meets(i, r)) break; out = r }
  return out
}
export function nextRank(i: RankInput) {
  const next = RANKS[RANKS.indexOf(rankFor(i)) + 1] as Exclude<Rank, 'E'> | undefined
  if (!next) return null
  const q = RANK_REQ[next]
  return {
    rank: next, items: [
      { label: `Nivel ${q.level}`, now: i.level, need: q.level },
      { label: 'Entrenamientos', now: i.workouts, need: q.workouts },
      ...(q.cycles ? [{ label: 'Ciclos evaluados', now: i.cycles, need: q.cycles }] : []),
      ...(q.compliance ? [{ label: 'Cumplimiento medio (%)', now: Math.round(i.avgCompliance * 100), need: q.compliance * 100 }] : []),
    ],
  }
}
