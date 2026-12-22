/**
 * IndexedDB mediante Dexie. Única puerta a los datos.
 * Todos los registros tienen id estable y marca de tiempo, base para una sincronización futura.
 */
import Dexie, { type Table } from 'dexie'
import { gymFromTags } from '@/arsenal/inventory'
import type { Achievement, Exercise, Gear, Gym, MissionCheck, Note, PersonalGoal, Profile, Program, Report, Session, Settings, TempStatus, XpEvent } from '@/domain/schemas'

interface ArsenalData { profile: Profile[]; gyms: Gym[]; settings: Settings[]; programs: Program[]; sessions: Session[] }
/** Completa datos anteriores al Arsenal y repara un gimnasio activo inexistente. No borra nada. */
export function withArsenal<T extends ArsenalData>(d: T): T {
  if (!d.profile.length) return d
  const old = !d.gyms.length, gyms = old ? [gymFromTags(d.profile[0].equipment, d.profile[0].unit)] : d.gyms, g = gyms[0]
  const s = d.settings[0] ?? DEFAULT_SETTINGS
  const link = <R extends { gymId?: string; gymName?: string }>(x: R): R => (old && !x.gymId ? { ...x, gymId: g.id, gymName: g.name } : x)
  return { ...d, gyms, settings: [gyms.some((x) => x.id === s.activeGymId) ? s : { ...s, activeGymId: g.id }], programs: d.programs.map(link), sessions: d.sessions.map(link) }
}
export class HunterDB extends Dexie {
  profile!: Table<Profile, string>
  programs!: Table<Program, string>
  sessions!: Table<Session, string>
  reports!: Table<Report, string>
  xp!: Table<XpEvent, string>
  checks!: Table<MissionCheck, string>
  achievements!: Table<Achievement, string>
  notes!: Table<Note, string>
  goals!: Table<PersonalGoal, string>
  customExercises!: Table<Exercise, string>
  gyms!: Table<Gym, string>
  /** Fichas añadidas por el usuario al catálogo general de equipamiento. */
  customGear!: Table<Gear, string>
  /** Estados temporales de equipos. Caducan solos y no entran en los respaldos. */
  tempStatus!: Table<TempStatus, string>
  settings!: Table<Settings, string>
  /** Copia de seguridad interna previa a una importación o borrado. */
  safety!: Table<{ id: string; at: number; json: string }, string>
  constructor(name = 'hunter-system') {
    super(name)
    this.version(1).stores({
      profile: 'id', programs: 'id, status, cycle', sessions: 'id, programId, date, status, scheduledId', reports: 'id, programId, cycle',
      xp: 'id, date, kind', checks: 'id, date', achievements: 'id', notes: 'id, date', goals: 'id', customExercises: 'id', settings: 'id', safety: 'id',
    })
    // v2: Arsenal. El equipo genérico del perfil pasa a ser el primer gimnasio y se enlaza el historial.
    this.version(2).stores({ gyms: 'id', customGear: 'id', tempStatus: 'id' }).upgrade(async (tx) => {
      const t = <T,>(n: string) => tx.table<T, string>(n)
      const m = withArsenal({ profile: await t<Profile>('profile').toArray(), gyms: [], settings: await t<Settings>('settings').toArray(), programs: await t<Program>('programs').toArray(), sessions: await t<Session>('sessions').toArray() })
      await t<Gym>('gyms').bulkPut(m.gyms); await t<Settings>('settings').bulkPut(m.settings); await t<Program>('programs').bulkPut(m.programs); await t<Session>('sessions').bulkPut(m.sessions)
    })
  }
}
export const db = new HunterDB()
export const DEFAULT_SETTINGS: Settings = { id: 'settings', reminders: false, reminderTime: '18:00', restSound: true, restVibrate: true, reduceMotion: false }
