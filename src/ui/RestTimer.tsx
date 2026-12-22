import { useEffect, useState } from 'react'
import { useData } from './data'
import { beep } from './sound'

const KEY = 'hs-rest'
type Rest = { end: number; total: number }
const read = (): Rest | null => { try { const r = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return r && typeof r.end === 'number' ? r : null } catch { return null } }
/** El fin del descanso se guarda como hora absoluta: sobrevive a bloquear el móvil o recargar. */
export function useRest() {
  const { settings } = useData()
  const [rest, setRest] = useState<Rest | null>(read), [now, setNow] = useState(Date.now())
  const write = (r: Rest | null) => { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY); setRest(r); setNow(Date.now()) }
  useEffect(() => {
    if (!rest) return
    const t = setInterval(() => {
      const n = Date.now(); setNow(n)
      if (n >= rest.end) {
        // Si terminó hace rato (app en segundo plano) no tiene sentido avisar tarde.
        if (n - rest.end < 5000) { if (settings.restSound) beep('rest'); if (settings.restVibrate) navigator.vibrate?.([200, 100, 200]) }
        write(null)
      }
    }, 250)
    return () => clearInterval(t)
  }, [rest, settings.restSound, settings.restVibrate])
  return { left: rest ? Math.max(0, Math.ceil((rest.end - now) / 1000)) : 0, total: rest?.total ?? 0, running: !!rest, start: (s: number) => write(s > 0 ? { end: Date.now() + s * 1000, total: s } : null), add: (s: number) => rest && write({ end: rest.end + s * 1000, total: Math.max(1, rest.total + s) }), stop: () => write(null) }
}
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
