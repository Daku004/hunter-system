import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { saveSettings } from '@/storage/actions'
import { createBackup, parseBackup, restoreBackup, undoRestore, wipeAll, type Backup } from '@/storage/backup'
import { db } from '@/storage/db'
import { buildIcs } from '@/profile/reminders'
import { attempt, say } from '@/ui/noticeQueue'
import { canShareFile, download } from '@/lib/files'
import { fmtDay, toISO } from '@hunter/core/lib/dates'
import { useData } from '@/ui/data'
import { Confirm, Field, Page, Panel } from '@/ui/kit'

export function SettingsPage() {
  const { settings: s, active, today } = useData(), file = useRef<HTMLInputElement>(null)
  const [incoming, setIncoming] = useState<Backup | null>(null), [wipe, setWipe] = useState(false)
  const safety = useLiveQuery(() => db.safety.get('ultima'), [])
  const quota = useLiveQuery(async () => { try { return { e: await navigator.storage.estimate(), p: await navigator.storage.persisted() } } catch { return null } }, [s.lastBackupAt])
  const Toggle = ({ k, label, hint }: { k: 'restSound' | 'restVibrate' | 'reduceMotion'; label: string; hint?: string }) => <label className="flex min-h-12 items-center justify-between gap-4 border-b border-edge py-2"><span>{label}{hint && <span className="block text-sm text-dim">{hint}</span>}</span><input type="checkbox" className="size-6 shrink-0 accent-[#38b6ff]" checked={s[k]} onChange={(e) => attempt(() => saveSettings({ [k]: e.target.checked }))} /></label>
  const backupFile = async () => new File([JSON.stringify(await createBackup())], `hunter-respaldo-${today}.json`, { type: 'application/json' })
  const reminders = async (on: boolean) => {
    if (on) {
      if (!('Notification' in window)) return say('Este navegador no admite avisos. Usa la opción de calendario.', 'error')
      if ((await Notification.requestPermission()) !== 'granted') return say('Los avisos están bloqueados en el navegador. Puedes usar la opción de calendario.', 'error')
    }
    await attempt(() => saveSettings({ reminders: on }))
  }
  return (
    <Page title="Ajustes y respaldo">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Copia de tus datos">
          <p className="text-dim">Tus datos viven solo en este navegador. Guarda un respaldo de vez en cuando. El que se descarga aquí no va cifrado.</p><Link className="btn mt-3 mb-1" to="/transferir">Pasar datos o proteger con contraseña</Link>
          <p className="mt-2">{s.lastBackupAt ? `Último respaldo: ${fmtDay(toISO(new Date(s.lastBackupAt))).toLowerCase()}.` : 'Todavía no has hecho ningún respaldo.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-main" onClick={() => attempt(async () => { const f = await backupFile(); download(f, f.name); await saveSettings({ lastBackupAt: Date.now() }) }, 'Respaldo descargado')}>Descargar respaldo</button>
            {'share' in navigator && <button className="btn" onClick={() => attempt(async () => { const f = await backupFile(); if (!canShareFile(f)) throw new Error('Este dispositivo no permite compartir el archivo. Descárgalo.'); try { await navigator.share({ files: [f] }); await saveSettings({ lastBackupAt: Date.now() }) } catch (e) { if ((e as Error).name !== 'AbortError') throw new Error('No se pudo compartir. Descárgalo.') } })}>Compartir</button>}
            <button className="btn" onClick={() => file.current?.click()}>Importar respaldo</button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" aria-label="Archivo de respaldo" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { const b = await attempt(async () => parseBackup(await f.text())); if (b) setIncoming(b) } }} />
          </div>
          {safety && <button className="btn mt-2" onClick={() => attempt(undoRestore, 'Datos anteriores recuperados')}>Deshacer la última importación o borrado</button>}
          {quota && <p className="mt-3 text-sm text-dim">Espacio usado: {((quota.e.usage ?? 0) / 1e6).toFixed(1).replace('.', ',')} MB. {quota.p ? 'El navegador protege estos datos.' : <>El navegador podría borrar los datos si falta espacio. <button className="block min-h-11 text-arc underline" onClick={async () => { const ok = await navigator.storage.persist(); say(ok ? 'Almacenamiento protegido.' : 'El navegador no lo ha concedido. Instalar la aplicación suele ayudar.', ok ? 'info' : 'error'); if (ok) await saveSettings({}) }}>Pedir protección</button></>}</p>}
        </Panel>
        <Panel title="Recordatorios">
          <label className="flex min-h-12 items-center justify-between gap-4"><span>Avisarme los días de entrenamiento<span className="block text-sm text-dim">Un aviso al día, solo mientras la aplicación esté abierta.</span></span><input type="checkbox" className="size-6 shrink-0 accent-[#38b6ff]" checked={s.reminders} onChange={(e) => reminders(e.target.checked)} /></label>
          <div className="mt-2"><Field label="Hora"><input type="time" className="field max-w-40" value={s.reminderTime} onChange={(e) => e.target.value && attempt(() => saveSettings({ reminderTime: e.target.value }))} /></Field></div>
          <p className="mt-4 text-dim">Para que el móvil te avise aunque la aplicación esté cerrada, añade las sesiones a tu calendario.</p>
          <button className="btn mt-2" disabled={!active} onClick={() => active && download(new Blob([buildIcs(active, s.reminderTime)], { type: 'text/calendar' }), `hunter-ciclo-${active.cycle}.ics`)}>Añadir a mi calendario (.ics)</button>
        </Panel>
        <Panel title="Durante el entrenamiento"><Toggle k="restSound" label="Sonido" hint="Al terminar el descanso y al desbloquear logros" /><Toggle k="restVibrate" label="Vibración" hint="Si el dispositivo lo permite" /><Toggle k="reduceMotion" label="Reducir animaciones" /></Panel>
        <Panel title="Instalar"><p className="text-dim">En Chrome o Edge, abre el menú y elige «Instalar aplicación». En iPhone, usa Compartir y «Añadir a pantalla de inicio». Después funciona sin conexión.</p></Panel>
        <Panel title="Importante"><p className="text-dim">HUNTER SYSTEM organiza y registra tu ejercicio. No sustituye a un entrenador ni a un profesional sanitario, no hace diagnósticos y sus recomendaciones son orientativas. Ante dolor, mareo u otro síntoma preocupante, deja de entrenar y pide ayuda profesional.</p></Panel>
        <Panel title="Empezar de cero"><p className="text-dim">Borra perfil, planes e historial de este dispositivo.</p><button className="btn btn-bad mt-3" onClick={() => setWipe(true)}>Borrar todos los datos</button></Panel>
      </div>
      <Confirm open={!!incoming} title="Importar respaldo" action="Sustituir mis datos" onNo={() => setIncoming(null)} onYes={async () => { const b = incoming!; setIncoming(null); await attempt(() => restoreBackup(b), 'Respaldo importado') }} body={incoming && <><p>Respaldo del {fmtDay(toISO(new Date(incoming.exportedAt))).toLowerCase()}: {incoming.data.profile[0]?.alias ?? 'sin perfil'}, {incoming.data.programs.length} planes y {incoming.data.sessions.length} sesiones.</p><p className="mt-2">Sustituye todo lo que hay ahora. Se guarda una copia de lo actual para poder deshacerlo.</p></>} />
      <Confirm open={wipe} title="Borrar todos los datos" danger action="Borrar todo" onNo={() => setWipe(false)} onYes={async () => { setWipe(false); await attempt(wipeAll) }} body="Se borrarán tu perfil, planes, sesiones y logros. Descarga antes un respaldo si quieres conservarlos." />
    </Page>
  )
}
