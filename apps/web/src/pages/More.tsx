import { useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteNote, saveNote } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { fmtDay } from '@hunter/core/lib/dates'
import { useData } from '@/ui/data'
import { Empty, Icon, Page, Panel } from '@/ui/kit'

export const More = () => (
  <Page title="Más"><ul className="grid gap-3 sm:grid-cols-2">{([['/arsenal', 'dumb', 'Arsenal', 'Gimnasios y equipamiento disponible'], ['/misiones', 'target', 'Misiones y rango', 'Misiones, objetivos personales y logros'], ['/historial', 'list', 'Historial', 'Entrenamientos, planes, informes y récords'], ['/ejercicios', 'play', 'Ejercicios', 'Catálogo con técnica e imágenes'], ['/notas', 'note', 'Notas', 'Sensaciones y observaciones'], ['/perfil', 'edit', 'Perfil', 'Objetivos, días y limitaciones'], ['/transferir', 'swap', 'Pasar datos', 'Entre tu PC, tu móvil y otros equipos'], ['/ajustes', 'gear', 'Ajustes y respaldo', 'Recordatorios, sonido y copia de datos']] as const).map(([to, i, t, s]) => (
    <li key={to}><Link to={to} className="panel flex items-center gap-4 hover:text-arc"><Icon name={i} size={26} className="text-arc" /><span><b className="font-display text-lg">{t}</b><span className="block text-dim">{s}</span></span></Link></li>))}</ul></Page>
)
export function Notes() {
  const { notes } = useData(), [t, setT] = useState(''), [edit, setEdit] = useState<string | null>(null), [et, setEt] = useState('')
  return (
    <Page title="Notas">
      <Panel><textarea className="field" rows={3} maxLength={4000} aria-label="Nueva nota" placeholder="¿Cómo te has sentido hoy?" value={t} onChange={(e) => setT(e.target.value)} /><button className="btn btn-main mt-2" disabled={!t.trim()} onClick={async () => { await attempt(() => saveNote(t.trim()), 'Nota guardada'); setT('') }}>Guardar nota</button></Panel>
      {!notes.length && <Panel><Empty>Tus notas son privadas y se quedan en este dispositivo.</Empty></Panel>}
      {[...notes].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at).map((n) => <Panel key={n.id} title={fmtDay(n.date)} action={<span><button className="btn btn-ghost" aria-label="Editar nota" onClick={() => { setEdit(n.id); setEt(n.text) }}><Icon name="edit" size={18} /></button><button className="btn btn-ghost" aria-label="Borrar nota" onClick={() => attempt(() => deleteNote(n.id), 'Nota borrada')}><Icon name="trash" size={18} /></button></span>}>
        {edit === n.id ? <><textarea className="field" rows={3} aria-label="Editar nota" value={et} onChange={(e) => setEt(e.target.value)} /><button className="btn btn-main mt-2" disabled={!et.trim()} onClick={async () => { await attempt(() => saveNote(et.trim(), n.id, n.date)); setEdit(null) }}>Guardar</button></> : <p className="whitespace-pre-wrap">{n.text}</p>}</Panel>)}
    </Page>
  )
}
