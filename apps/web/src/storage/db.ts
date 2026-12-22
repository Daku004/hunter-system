/**
 * IndexedDB mediante Dexie. Única puerta a los datos.
 * Todos los registros tienen id estable y marca de tiempo, base para una sincronización futura.
 */
import Dexie, { type Table } from 'dexie'
import { withArsenal } from '@hunter/core/transfer/backup'
import type { Discarded } from '@hunter/core/transfer/merge'
import type { Mark, SyncState, Vector } from '@hunter/core/transfer/sync'
import { env } from '@/lib/env'
import type { Achievement, Exercise, Gear, Gym, MissionCheck, Note, PersonalGoal, Profile, Program, Report, Session, Settings, TempStatus, XpEvent } from '@hunter/core/domain/schemas'

export interface Peer { id: string; name: string; platform: string; knows: Vector; at: number }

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
  safety!: Table<{ id: string; at: number; json: string; sync?: SyncState }, string>
  /** Identidad de este equipo y marcas de cambios. */
  sync!: Table<Omit<SyncState, 'marks'> & { id: 'me'; name: string }, string>
  marks!: Table<Mark & { k: string }, string>
  /** Otros equipos y lo que confirmaron conocer en su último archivo. */
  peers!: Table<Peer, string>
  /** Valores descartados al resolver conflictos. */
  conflicts!: Table<Discarded & { id: string; at: number }, string>
  constructor(name = 'hunter-system') {
    super(name)
    this.version(1).stores({
      profile: 'id', programs: 'id, status, cycle', sessions: 'id, programId, date, status, scheduledId', reports: 'id, programId, cycle',
      xp: 'id, date, kind', checks: 'id, date', achievements: 'id', notes: 'id, date', goals: 'id', customExercises: 'id', settings: 'id', safety: 'id',
    })
    // v2: Arsenal. El equipo genérico del perfil pasa a ser el primer gimnasio y se enlaza el historial.
    this.version(2).stores({ gyms: 'id', customGear: 'id', tempStatus: 'id' }).upgrade(async (tx) => {
      const t = <T,>(n: string) => tx.table<T, string>(n)
      const m = withArsenal({ profile: await t<Profile>('profile').toArray(), gyms: [], settings: await t<Settings>('settings').toArray(), programs: await t<Program>('programs').toArray(), sessions: await t<Session>('sessions').toArray() }, env())
      await t<Gym>('gyms').bulkPut(m.gyms); await t<Settings>('settings').bulkPut(m.settings); await t<Program>('programs').bulkPut(m.programs); await t<Session>('sessions').bulkPut(m.sessions)
    })
    // v3: transferencia entre equipos.
    this.version(3).stores({ sync: 'id', marks: 'k', peers: 'id', conflicts: 'id, at' })
  }
}
export const db = new HunterDB()
