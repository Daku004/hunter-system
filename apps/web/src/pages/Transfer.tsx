import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import type { MergeResult } from '@hunter/core/transfer/merge'
import { fmtDay, fmtShort, toISO } from '@hunter/core/lib/dates'
import { saveSettings } from '@/storage/actions'
import { undoRestore } from '@/storage/backup'
import { db, type Peer } from '@/storage/db'
import { canLock } from '@/storage/lock'
import { applyMerge, exportPackage, NeedsPassword, openFile, preview, renameDevice, restoreOpened, type Opened } from '@/storage/transfer'
import type { Kind } from '@hunter/core/transfer/package'
import { MAX_PASSWORD, MIN_PASSWORD } from '@hunter/core/transfer/lock'
import { canShareFile, download } from '@/lib/files'
import { attempt } from '@/ui/noticeQueue'
import { useData } from '@/ui/data'
import { Confirm, Field, Icon, Page, Panel, Warn } from '@/ui/kit'

const when = (ms: number) => fmtDay(toISO(new Date(ms))).toLowerCase()
const KIND: Record<Kind, string> = { respaldo: 'Respaldo completo', transferencia: 'Transferencia completa', incremental: 'Solo novedades' }

export function Transfer() {
  const d = useData()
  const me = useLiveQuery(() => db.sync.get('me'), []), peers = useLiveQuery(() => db.peers.toArray(), []), safety = useLiveQuery(() => db.safety.get('ultima'), []), log = useLiveQuery(() => db.conflicts.orderBy('at').reverse().limit(50).toArray(), [])
  const [busy, setBusy] = useState(false), [ready, setReady] = useState<{ file: File; records: number } | null>(null)
  const [secret, setSecret] = useState<{ password: string; repeat: string } | null>(null)
  const make = async (kind: Kind, peer?: Peer) => {
    setBusy(true); setReady(null)
    const r = await attempt(() => exportPackage(kind, peer, secret ?? undefined))
    if (r) { download(r.file, r.file.name); setReady(r); if (kind === 'respaldo') await attempt(() => saveSettings({ lastBackupAt: Date.now() })) }
    setBusy(false)
  }
  return (
    <Page title="Pasar datos entre equipos" sub="Sin Internet ni cuentas: guardas un archivo en un equipo y lo abres en el otro.">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Enviar">
          {d.open && <div className="mb-3"><Warn>La sesión en curso no se incluye en las transferencias hasta que la termines.</Warn></div>}
          <Field label="Nombre de este equipo" hint="El otro equipo lo verá al recibir tus datos."><input className="field" maxLength={40} key={me?.name} defaultValue={me?.name ?? 'Navegador'} onBlur={(e) => e.target.value.trim() !== (me?.name ?? 'Navegador') && attempt(() => renameDevice(e.target.value))} /></Field>
          <div className="mt-4 border-y border-edge py-2">
          <label className="flex min-h-12 items-center justify-between gap-4"><span>Proteger los archivos con contraseña<span className="block text-sm text-dim">Se aplica a lo que guardes desde esta pantalla, también al respaldo.</span></span><input type="checkbox" className="size-6 shrink-0 accent-[#38b6ff]" disabled={!canLock()} checked={!!secret} onChange={(e) => setSecret(e.target.checked ? { password: '', repeat: '' } : null)} /></label>
          {!canLock() && <p className="text-sm text-dim">Solo está disponible si abres la aplicación desde HTTPS o localhost.</p>}
          {secret && <div className="mt-3 space-y-3">
            <Secret label="Contraseña" hint={`Al menos ${MIN_PASSWORD} caracteres.`} value={secret.password} onChange={(password) => setSecret({ ...secret, password })} />
            <Secret label="Repite la contraseña" value={secret.repeat} onChange={(repeat) => setSecret({ ...secret, repeat })} />
            <Warn>Si la olvidas, nadie podrá abrir ese archivo. No se guarda en ningún sitio.</Warn>
          </div>}
          </div>
          <div className="mt-4 space-y-2">
            {peers?.map((p) => <button key={p.id} className="btn w-full" disabled={busy} onClick={() => make('incremental', p)}>Solo lo nuevo para «{p.name}»</button>)}
            <button className="btn btn-main w-full" disabled={busy} onClick={() => make('transferencia')}>Guardar archivo con todo mi progreso</button>
          </div>
          {!!peers?.length && <p className="mt-2 text-sm text-dim">Lo nuevo se calcula desde el último archivo que recibiste de ese equipo. Si dudas, envía todo: no se duplica nada.</p>}
          {ready && <div role="status" className="mt-3 border border-edge p-3"><p><b className="font-medium">Archivo guardado</b></p><p className="num break-all text-dim">{ready.file.name}, {(ready.file.size / 1024).toFixed(0)} KB</p>{canShareFile(ready.file) && <button className="btn mt-2" onClick={() => navigator.share({ files: [ready.file] }).catch(() => {})}><Icon name="share" size={18} />Compartir</button>}</div>}
          <p className="mt-3 text-sm text-dim">{secret ? 'El archivo irá cifrado con tu contraseña.' : 'El archivo no va cifrado e incluye tus limitaciones físicas y tu historial. Envíalo solo a equipos tuyos o protégelo con contraseña.'}</p>
        </Panel>
        <Receive />
        <Panel title="Respaldo completo"><p className="text-dim">Una copia de todo, también de los ajustes de este equipo, para guardarla o restaurarla más adelante.{secret && ' Irá cifrada con tu contraseña.'}</p><button className="btn mt-3" disabled={busy} onClick={() => make('respaldo')}>Guardar respaldo</button></Panel>
        <Panel title="Deshacer">{safety ? <><p className="text-dim">Hay una copia de cómo estaban tus datos el {when(safety.at)}, antes del último cambio importante. Al recuperarla se pierde lo registrado después.</p><Undo /></> : <p className="text-dim">Antes de cada importación se guarda una copia para poder volver atrás.</p>}</Panel>
      </div>
      {!!log?.length && <Panel title="Conflictos resueltos"><p className="text-dim">Lo que descartaste al elegir se conserva aquí para consultarlo.</p><ul className="mt-2 divide-y divide-edge">{log.map((c) => <li key={c.id} className="py-3"><p><b className="font-medium">{c.title}</b> <span className="text-sm text-dim">{fmtShort(toISO(new Date(c.at)))}</span></p><dl className="mt-1 grid gap-2 sm:grid-cols-2"><div><dt className="text-sm text-dim">Se quedó</dt><dd className="num whitespace-pre-line">{c.kept}</dd></div><div><dt className="text-sm text-dim">Se descartó</dt><dd className="num whitespace-pre-line text-dim">{c.discarded}</dd></div></dl></li>)}</ul></Panel>}
    </Page>
  )
}

/** Contraseña que se puede mostrar para comprobarla. */
function Secret({ label, hint, value, onChange, fresh = true }: { label: string; hint?: string; value: string; onChange: (v: string) => void; fresh?: boolean }) {
  const [seen, setSeen] = useState(false)
  return <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><Field label={label} hint={hint}><input className="field" type={seen ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'off'} autoCapitalize="off" spellCheck={false} maxLength={MAX_PASSWORD} value={value} onChange={(e) => onChange(e.target.value)} /></Field></div><button type="button" className="btn mt-7" aria-pressed={seen} aria-label={`Mostrar: ${label}`} onClick={() => setSeen(!seen)}>{seen ? 'Ocultar' : 'Mostrar'}</button></div>
}

function Undo() {
  const [ask, setAsk] = useState(false)
  return <><button className="btn mt-3" onClick={() => setAsk(true)}>Volver a esa copia</button><Confirm open={ask} danger title="Volver a la copia anterior" action="Volver atrás" onNo={() => setAsk(false)} onYes={async () => { setAsk(false); await attempt(undoRestore, 'Datos anteriores recuperados') }} body="Todo quedará como antes de la última importación o borrado. Lo que hayas registrado después se perderá." /></>
}

/** Abrir un archivo, ver qué cambia, resolver conflictos y combinar. También sirve en un equipo sin datos. */
export function Receive({ first }: { first?: boolean }) {
  const d = useData(), nav = useNavigate(), input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<Opened | null>(null), [answers, setAnswers] = useState<Record<string, string>>({}), [res, setRes] = useState<MergeResult | null>(null), [same, setSame] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState<string[] | null>(null), [replace, setReplace] = useState(false)
  const [locked, setLocked] = useState<File | null>(null), [password, setPassword] = useState('')
  const hunter = useLiveQuery(() => db.sync.get('me'), [])
  const reset = () => { setOpen(null); setRes(null); setAnswers({}); setSame(false); setError(''); setLocked(null); setPassword('') }
  const run = async <T,>(fn: () => Promise<T>) => { setBusy(true); setError(''); try { return await fn() } catch (e) { if (e instanceof NeedsPassword) return undefined; setError(e instanceof Error ? e.message : 'No se pudo completar.'); return undefined } finally { setBusy(false) } }
  const load = async (f: File, key?: string) => {
    if (key === undefined) { reset(); setDone(null) }
    const o = await run(async () => { try { return await openFile(f, key) } catch (e) { if (e instanceof NeedsPassword) setLocked(f); throw e } })
    if (!o) return
    setLocked(null); setPassword('')
    setOpen(o)
    if (o.type === 'hunter') { const r = await run(() => preview(o.pkg, {})); if (r) setRes(r) }
  }
  const choose = async (id: string, v: string) => { const next = { ...answers, [id]: v }; setAnswers(next); if (open?.type === 'hunter') { const r = await run(() => preview(open.pkg, next)); if (r) setRes(r) } }
  const finish = async () => {
    if (open?.type !== 'hunter') return
    const r = await run(() => applyMerge(open.pkg, answers))
    if (r) { reset(); setDone([...(r.lines.length ? r.lines : ['No había cambios']), ...r.notices]); if (first) nav('/') }
  }
  const swap = async () => { setReplace(false); if (open && await run(async () => { await restoreOpened(open); return true })) { reset(); setDone(['Tus datos se han sustituido por los del respaldo']); if (first) nav('/') } }
  const m = open?.type === 'hunter' ? open.pkg.manifest : null, b = open?.backup
  // Dos historiales que nunca se han enlazado: puede ser de otra persona.
  const stranger = !!m && !!d.profile && hunter?.hunterId !== m.hunterId && !(hunter && m.knows[hunter.me])
  const pending = res?.questions.filter((q) => !answers[q.id]).length ?? 0
  return (
    <Panel title={first ? 'Ya uso HUNTER SYSTEM en otro equipo' : 'Recibir'}>
      <p className="text-dim">{first ? 'Abre aquí el archivo que guardaste en él y sigue donde lo dejaste.' : 'Abre un archivo .hunter o un respaldo .json. Verás qué cambia antes de guardar nada.'}</p>
      <button className={`btn mt-3 ${first ? '' : 'btn-main w-full'}`} disabled={busy} onClick={() => input.current?.click()}>{open ? 'Abrir otro archivo' : 'Abrir archivo'}</button>
      <input ref={input} type="file" accept=".hunter,.json,application/json,application/octet-stream,application/zip" className="hidden" aria-label="Archivo de datos" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f) }} />
      <div aria-live="polite">
        {busy && !open && <p className="mt-3 text-dim">Comprobando el archivo…</p>}
        {error && <div className="mt-3"><Warn tone="bad">{error}</Warn></div>}
        {done && <div className="mt-3 border border-edge p-3"><p className="font-medium">Datos guardados</p><ul className="mt-1 list-disc space-y-1 pl-5 text-dim">{done.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </div>
      {locked && <form className="mt-4 space-y-3 border-t border-edge pt-3" onSubmit={(e) => { e.preventDefault(); void load(locked, password) }}>
        <p>«{locked.name}» está protegido.</p>
        <Secret label="Contraseña del archivo" fresh={false} value={password} onChange={setPassword} />
        <button className="btn btn-main w-full" disabled={busy || !password}>Abrir con contraseña</button>
        <button type="button" className="btn btn-ghost w-full" onClick={reset}>Cancelar</button>
      </form>}
      {m && <div className="mt-4 border-t border-edge pt-3">
        <p><b className="font-medium">{KIND[m.kind]} de «{m.installation.name}»</b></p>
        <p className="text-dim">{m.about.alias}, {when(Date.parse(m.exportedAt))}. {m.about.sessions} {m.about.sessions === 1 ? 'entrenamiento' : 'entrenamientos'}{m.about.from && ` entre el ${fmtShort(m.about.from)} y el ${fmtShort(m.about.to!)}`}.</p>
        {res && <>
          {res.gap && <div className="mt-3"><Warn>Falta un archivo anterior de ese equipo. Puedes añadir lo recibido, pero pídele después un archivo con todo.</Warn></div>}
          <h3 className="mt-4">Qué cambia en este equipo</h3>
          {res.lines.length ? <ul className="mt-1 list-disc space-y-1 pl-5">{res.lines.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-dim">Nada: ya tienes todo lo que contiene.</p>}
          {res.notices.length > 0 && <div className="mt-3 space-y-2">{res.notices.map((x) => <Warn key={x} tone="arc">{x}</Warn>)}</div>}
          {res.questions.length > 0 && <div className="mt-4 space-y-4"><h3>{res.questions.length === 1 ? 'Un dato cambió en los dos equipos' : `${res.questions.length} datos cambiaron en los dos equipos`}</h3>
            {res.questions.map((q) => <fieldset key={q.id} className="border border-edge p-3"><legend className="px-1 font-medium">{q.title}</legend>{q.detail && <p className="mb-2 text-sm text-dim">{q.detail}</p>}
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">{q.options.map((o) => <label key={o.value} className="flex cursor-pointer gap-3 border border-edge p-3 has-checked:border-arc has-checked:bg-[#0d1a33]"><input type="radio" name={q.id} className="mt-1 size-5 shrink-0 accent-[#38b6ff]" checked={answers[q.id] === o.value} onChange={() => choose(q.id, o.value)} /><span><b className="font-medium">{o.label}</b><span className="num block whitespace-pre-line text-dim">{o.text}</span></span></label>)}</div></fieldset>)}</div>}
          {stranger && <label className="mt-4 flex gap-3 border border-edge p-3"><input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-[#38b6ff]" checked={same} onChange={(e) => setSame(e.target.checked)} /><span>Los dos historiales son míos<span className="block text-sm text-dim">Es la primera vez que unes estos equipos. Aquí está {d.profile!.alias}, con {d.sessions.length} entrenamientos; en el archivo, {m.about.alias}, con {m.about.sessions}.</span></span></label>}
          {(res.lines.length > 0 || res.questions.length > 0 || stranger) && <><button className="btn btn-main mt-4 w-full" disabled={busy || pending > 0 || (stranger && !same)} onClick={finish}>{d.profile ? 'Combinar con mis datos' : 'Traer mis datos'}</button>{pending > 0 && <p className="mt-2 text-sm text-dim">Elige una opción en cada dato para continuar.</p>}</>}
        </>}
        <button className="btn btn-ghost mt-2 w-full" onClick={reset}>Cancelar</button>
      </div>}
      {b && <div className="mt-4 border-t border-edge pt-3"><p className="text-dim">Respaldo del {when(Date.parse(b.exportedAt))}: {b.data.profile[0]?.alias ?? 'sin perfil'}, {b.data.programs.length} {b.data.programs.length === 1 ? 'plan' : 'planes'} y {b.data.sessions.length} {b.data.sessions.length === 1 ? 'sesión' : 'sesiones'}.</p><button className="btn mt-2" disabled={busy} onClick={() => (d.profile ? setReplace(true) : void swap())}>{d.profile ? 'Sustituir mis datos por el respaldo' : 'Restaurar respaldo'}</button></div>}
      <Confirm open={replace} title="Sustituir mis datos" danger action="Sustituir" onNo={() => setReplace(false)} onYes={swap} body="Se reemplaza todo lo que hay ahora por el contenido del respaldo. Se guarda una copia de lo actual para poder deshacerlo." />
    </Panel>
  )
}
