/**
 * Recordatorios. Un sitio sin servidor no puede despertar un móvil cerrado, así que hay dos vías:
 * aviso local mientras la aplicación está abierta y exportación .ics al calendario del dispositivo.
 */
import type { Program } from '@hunter/core/domain/schemas'
import { db } from '@/storage/db'
import { DEFAULT_SETTINGS } from '@hunter/core/domain/defaults'
import { today } from '@/lib/env'

async function check() {
  const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS
  if (!s.reminders || !('Notification' in window) || Notification.permission !== 'granted') return
  const now = new Date(), hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, d = today()
  if (hhmm < s.reminderTime || localStorage.getItem('hs-reminded') === d) return
  const p = await db.programs.where('status').equals('activo').first()
  const slot = p?.schedule.find((x) => x.date === d && !x.skipped)
  if (!p || !slot || await db.sessions.where('scheduledId').equals(slot.id).filter((x) => x.programId === p.id).count()) return
  localStorage.setItem('hs-reminded', d)
  const body = `Hoy toca ${p.days.find((x) => x.id === slot.dayId)?.name}. Si necesitas descansar, puedes moverla.`
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) await reg.showNotification('HUNTER SYSTEM', { body, icon: 'icons/icon-192.png', tag: 'entreno' })
  else new Notification('HUNTER SYSTEM', { body })
}
export function startReminders() {
  void check()
  const t = setInterval(() => void check(), 60_000)
  return () => clearInterval(t)
}
export function buildIcs(p: Program, time: string): string {
  const esc = (s: string) => s.replace(/([,;\\])/g, '\\$1'), hm = time.replace(':', '')
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
  const ev = p.schedule.filter((s) => !s.skipped && s.date >= today()).flatMap((s) => {
    const d = p.days.find((x) => x.id === s.dayId)!
    return ['BEGIN:VEVENT', `UID:${p.id}-${s.id}@hunter-system`, `DTSTAMP:${stamp}`, `DTSTART:${s.date.replace(/-/g, '')}T${hm}00`, 'DURATION:PT1H', `SUMMARY:${esc(`Entrenar: ${d.name}`)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Entrenamiento', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT']
  })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HUNTER SYSTEM//ES', ...ev, 'END:VCALENDAR'].join('\r\n')
}
