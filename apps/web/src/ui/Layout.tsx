import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useData } from './data'
import { Icon } from './kit'
import { startReminders } from '@/profile/reminders'

const NAV = [['/', 'home', 'Inicio'], ['/plan', 'plan', 'Plan'], ['/calendario', 'cal', 'Calendario'], ['/progreso', 'chart', 'Progreso'], ['/mas', 'more', 'Más']] as const

export function Layout() {
  const { open, settings } = useData()
  const loc = useLocation()
  const inSession = loc.pathname.startsWith('/sesion/')
  const main = useRef<HTMLElement>(null), came = useRef(false)
  // Cambiar de pantalla no recarga la página: el título y el foco se ponen a mano, cuando aparece el encabezado.
  useEffect(() => {
    scrollTo(0, 0)
    const move = came.current; came.current = true
    let tries = 0
    const t = setInterval(() => {
      const h = main.current?.querySelector('h1')
      if (h) {
        document.title = `${loc.pathname === '/' ? 'Inicio' : inSession ? 'Entrenamiento' : h.textContent} · HUNTER SYSTEM`
        if (move && !document.querySelector('dialog[open],[role=alertdialog]') && !document.activeElement?.closest('main input,main textarea')) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
      }
      if (h || ++tries > 60) clearInterval(t)
    }, 50)
    return () => clearInterval(t)
  }, [loc.pathname])
  useEffect(() => startReminders(), [settings.reminders, settings.reminderTime])
  const { needRefresh: [fresh, setFresh], updateServiceWorker } = useRegisterSW()
  return (
    <div className={`mx-auto flex min-h-dvh max-w-6xl ${settings.reduceMotion ? 'calm' : ''}`}>
      <button className="btn btn-main sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2" onClick={() => main.current?.focus()}>Ir al contenido</button>
      <nav aria-label="Principal" className={`${inSession ? 'max-lg:hidden' : ''} fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-[#080d1c] pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:h-dvh lg:w-52 lg:shrink-0 lg:border-t-0 lg:border-r lg:bg-transparent lg:p-4`}>
        <Link to="/" className="mb-4 hidden py-2 font-display text-lg font-bold lg:block">HUNTER <span className="text-arc">SYSTEM</span></Link>
        <ul className="flex justify-around lg:flex-col lg:gap-1">
          {NAV.map(([to, icon, label]) => (
            <li key={to} className="flex-1"><NavLink to={to} end={to === '/'} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base ${isActive ? 'text-arc lg:bg-raise' : 'text-dim hover:text-ink'}`}><Icon name={icon} size={22} />{label}</NavLink></li>
          ))}
        </ul>
      </nav>
      <main ref={main} tabIndex={-1} className={`min-w-0 flex-1 p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:p-8 ${inSession ? 'pb-4' : 'pb-24'}`}>
        {fresh && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-arc bg-raise p-3"><span>Hay una versión nueva de la aplicación.</span><span className="flex gap-2"><button className="btn btn-ghost" onClick={() => setFresh(false)}>Después</button><button className="btn btn-main" onClick={() => updateServiceWorker(true)}>Actualizar</button></span></div>}
        {open && !inSession && <Link to={`/sesion/${open.id}`} className="mb-4 flex items-center justify-between gap-3 border border-arc bg-[#12305a] p-3"><span><b className="font-display">Sesión en curso:</b> {open.dayName}</span><span className="flex items-center gap-1 font-display font-semibold text-arc">Continuar<Icon name="right" /></span></Link>}
        <Outlet />
      </main>
    </div>
  )
}
