/** La puerta de Android: texto que entra, texto que sale. */
import { expect, it } from 'vitest'
import { call, operations } from '@hunter/core/bridge'
import { dataSchema } from '@hunter/core/transfer/backup'
import { kotlin } from '../scripts/kotlin'
import { profile } from '@hunter/core/testing/fixtures'

let n = 0
const run = (op: string, input: unknown = null, today = '2026-01-05') => JSON.parse(call(op, JSON.stringify(input), { now: Date.parse(`${today}T09:00:00Z`), today }, () => String(n++)))

it('da de alta, aprueba y abre una sesión con datos válidos', () => {
  const { ok } = run('setup', { gymName: 'Casa', gear: ['mancuernas', 'banco-ajustable'], profile: profile() })
  expect(ok.proposal.status).toBe('propuesto')
  const data = { profile: [ok.profile], programs: [ok.proposal], gyms: [ok.gym], settings: [ok.settings], sessions: [], reports: [], xp: [], checks: [], achievements: [], notes: [], goals: [], customExercises: [], customGear: [] }
  data.programs = run('approve', { data, programId: ok.proposal.id, startDate: '2026-01-05' }).ok.programs
  const p = data.programs[0], got = run('begin', { data, programId: p.id, slotId: p.schedule[0].id }).ok
  expect(got.session.entries.length).toBeGreaterThan(2)
  expect(dataSchema.safeParse({ ...data, sessions: [got.session] }).success).toBe(true)
  // Repetir la llamada continúa la misma sesión.
  expect(run('begin', { data: { ...data, sessions: [got.session] }, programId: p.id, slotId: p.schedule[0].id }).ok.session.id).toBe(got.session.id)
  expect(run('finish', { data: { ...data, sessions: [got.session] }, sessionId: got.session.id, notes: '' })).toEqual({ error: 'No hay ninguna serie completada. Registra una o descarta la sesión.' })
})
it('los errores vuelven como texto y no rompen nada', () => {
  expect(run('toString').error).toMatch(/desconocida/)
  expect(run('approve', { data: { profile: [], programs: [], sessions: [] }, programId: 'x', startDate: '2026-01-05' }).error).toBeTypeOf('string')
  expect(Object.keys(operations).length).toBeGreaterThan(5)
})
it('genera las clases Kotlin de todos los esquemas', () => {
  const code = kotlin('p')
  for (const c of ['Profile', 'Program', 'Session', 'Report', 'Gym', 'Gear', 'Settings', 'XpEvent']) expect(code).toContain(`data class ${c}(`)
  expect(code).not.toContain('undefined')
  const names = [...code.matchAll(/^(?:enum|data) class (\w+)/gm)].map((m) => m[1])
  expect(new Set(names).size).toBe(names.length)
})
