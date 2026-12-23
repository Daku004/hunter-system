import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { DataProvider, useData } from './ui/data'
import { Layout } from './ui/Layout'
import { Notices } from './ui/Notices'
import { syncRewards } from './storage/actions'
import { createBackup } from './storage/backup'
import { download } from './lib/files'
import { Dashboard } from './pages/Dashboard'
import { Setup } from './pages/Setup'
import { Proposal } from './pages/Proposal'
import { Plan } from './pages/Plan'
import { Workout } from './pages/Workout'
import { Calendar } from './pages/Calendar'
import { Missions } from './pages/Missions'
import { Catalog, ExercisePage } from './pages/Catalog'
import { History, ProgramPage, SessionPage } from './pages/History'
import { ReportPage } from './pages/ReportPage'
import { Arsenal } from './pages/Arsenal'
import { More, Notes } from './pages/More'
import { Transfer } from './pages/Transfer'
import { SettingsPage } from './pages/SettingsPage'
const Progress = lazy(() => import('./pages/Progress'))

const Loading = () => <div className="grid min-h-dvh place-items-center font-display text-dim" role="status">Iniciando sistema…</div>

/** Ante un fallo inesperado, los datos siguen a salvo y se pueden descargar. */
class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
        <h1 className="text-2xl">Algo ha fallado en esta pantalla</h1>
        <p className="text-dim">Tus registros siguen guardados en el dispositivo. Puedes recargar o descargar un respaldo.</p>
        <pre className="overflow-auto border border-edge p-2 text-sm text-dim">{this.state.error.message}</pre>
        <button className="btn btn-main" onClick={() => { location.hash = '#/'; location.reload() }}>Recargar</button>
        <button className="btn" onClick={async () => download(new Blob([JSON.stringify(await createBackup())], { type: 'application/json' }), 'hunter-respaldo.json')}>Descargar respaldo</button>
      </div>
    )
  }
}

/** Sin perfil no hay Layout, que es quien activa el modo sin conexión y avisa de versiones nuevas. */
function FirstRun() {
  useRegisterSW()
  return <Setup />
}

function Screens() {
  const { profile, active, proposal, today } = useData()
  useEffect(() => { if (profile) void syncRewards().catch(console.error) }, [profile?.id, today])
  if (!profile) return <Routes><Route path="*" element={<FirstRun />} /></Routes>
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={active || !proposal ? <Dashboard /> : <Navigate to="/propuesta" replace />} />
          <Route path="perfil" element={<Setup />} />
          <Route path="propuesta" element={<Proposal />} />
          <Route path="plan" element={<Plan />} />
          <Route path="sesion/:id" element={<Workout />} />
          <Route path="calendario" element={<Calendar />} />
          <Route path="progreso" element={<Progress />} />
          <Route path="misiones" element={<Missions />} />
          <Route path="ejercicios" element={<Catalog />} />
          <Route path="ejercicios/:id" element={<ExercisePage />} />
          <Route path="historial" element={<History />} />
          <Route path="historial/sesion/:id" element={<SessionPage />} />
          <Route path="historial/plan/:id" element={<ProgramPage />} />
          <Route path="informe/:id" element={<ReportPage />} />
          <Route path="arsenal" element={<Arsenal />} />
          <Route path="notas" element={<Notes />} />
          <Route path="ajustes" element={<SettingsPage />} />
          <Route path="transferir" element={<Transfer />} />
          <Route path="mas" element={<More />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
export const App = () => (
  <Boundary><DataProvider fallback={<Loading />}><HashRouter><Screens /><Notices /></HashRouter></DataProvider></Boundary>
)
