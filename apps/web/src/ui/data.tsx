/** Datos vivos: cualquier cambio en IndexedDB actualiza las pantallas. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Exercise, Gear, Gym, Note, Profile, Program, Session, Settings, TempStatus } from '@hunter/core/domain/schemas'
import { db } from '@/storage/db'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { snapshot } from '@/storage/actions'
import { inventoryOf, type Inventory } from '@hunter/core/arsenal/inventory'
import { GEAR } from '@hunter/core/data/equipment'
import { overview, type Overview, type Snapshot } from '@hunter/core/stats/stats'
import { today } from '@/lib/env'

export interface AppData extends Snapshot {
  settings: Settings; notes: Note[]; map: Map<string, Exercise>; active?: Program; proposal?: Program; open?: Session; today: string; stats: Overview
  gyms: Gym[]; gym?: Gym; temp: TempStatus[]; customGear: Gear[]; gearMap: Map<string, Gear>
  /** Inventario activo, sin contar estados temporales. */
  inv: Inventory
  /** El gimnasio de un plan; si ya no existe, el activo. */
  invOf: (p?: Program) => Inventory
}
const Ctx = createContext<AppData | null>(null)
export function DataProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const raw = useLiveQuery(async () => ({ snap: await snapshot(), settings: (await db.settings.get('settings')) ?? DEFAULT_SETTINGS, notes: await db.notes.toArray(), gyms: await db.gyms.toArray(), temp: await db.tempStatus.toArray(), customGear: await db.customGear.toArray() }), [])
  // Si la app queda abierta de un día para otro, el día avanza al volver a ella o en un minuto.
  const [day, setDay] = useState(today)
  useEffect(() => {
    const tick = () => setDay(today())
    const t = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); window.removeEventListener('focus', tick) }
  }, [])
  const value = useMemo<AppData | null>(() => {
    if (!raw) return null
    const gyms = [...raw.gyms].sort((a, b) => a.createdAt - b.createdAt), gym = gyms.find((g) => g.id === raw.settings.activeGymId), inv = inventoryOf(gym)
    return {
    gyms, gym, inv, temp: raw.temp, customGear: raw.customGear, gearMap: new Map([...GEAR, ...raw.customGear].map((g) => [g.id, g])),
    invOf: (p) => { const g = p?.gymId && gyms.find((x) => x.id === p.gymId); return g ? inventoryOf(g) : inv },
    ...raw.snap, settings: raw.settings, notes: raw.notes, today: day, map: new Map(raw.snap.exercises.map((e) => [e.id, e])),
    active: raw.snap.programs.find((p) => p.status === 'activo'), proposal: raw.snap.programs.find((p) => p.status === 'propuesto'),
    open: raw.snap.sessions.find((s) => s.status === 'activa'), stats: overview(raw.snap, day),
    }
  }, [raw, day])
  return value ? <Ctx value={value}>{children}</Ctx> : fallback
}
export const useData = () => useContext(Ctx)!
/** Para pantallas a las que solo se llega con perfil. */
/** Inventario de este momento: descuenta lo ocupado o averiado hoy. */
export const useInvNow = () => { const { gym, temp } = useData(); return inventoryOf(gym, { temp, now: Date.now() }) }
export const useProfile = (): Profile => useData().profile!
