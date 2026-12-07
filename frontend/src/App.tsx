import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AreaContent from '@/components/ui/AreaContent'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import ProtectedRoute from './components/ui/ProtectedRoute'
import { personalAccess } from './lib/personalAccess'
import BeeLoader from './components/ui/BeeLoader'
import { lazy, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { getSession } from './lib/auth'
import type { StartupSession } from './lib/auth'
import { useAuthStore } from './store/auth'

const AppPage = lazy(() => import('./pages/AppPage'))
const MemberHome = lazy(() => import('./pages/personal/MemberHome'))
const PublicProposalPage = lazy(() => import('./pages/PublicProposalPage'))
const AdminPage = lazy(() => import('./pages/admin/AdminPage'))

function AccountWorkspace() {
  const user=useAuthStore(state=>state.user)
  return <AreaContent key={user?.id} fullscreen>{user?.role==='member'&&!user.betaTester?<MemberHome/>:<AppPage/>}</AreaContent>
}

function AppStartup() {
  const [initialSession, setInitialSession] = useState<StartupSession | null>(null)
  const [entrance, setEntrance] = useState(0)
  const setAuth = useAuthStore(state => state.setAuth)
  const clearAuth = useAuthStore(state => state.clearAuth)
  const prepareAccess = useCallback(async (signal: AbortSignal) => {
    const pathname = window.location.pathname
    if (personalAccess || (pathname === '/login' || pathname === '/cadastro' || pathname === '/redefinir-senha')) return
    const user = await getSession(signal)
    signal.throwIfAborted()
    if (user) setAuth(user)
    else clearAuth()
    if (window.location.pathname === pathname) setInitialSession({ user })
  }, [setAuth, clearAuth])
  const consumeInitialSession = useCallback(() => setInitialSession(null), [])
  useEffect(() => {
    const discardSnapshot = () => setInitialSession(null)
    window.addEventListener('popstate', discardSnapshot)
    return () => window.removeEventListener('popstate', discardSnapshot)
  }, [])
  return (
    <BeeLoader key={entrance} prepare={prepareAccess}>
      <Routes>
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route path="/redefinir-senha" element={personalAccess ? <Navigate to="/" replace /> : <ResetPasswordPage />} />
        <Route path="/login" element={personalAccess ? <Navigate to="/" replace /> : <LoginPage onSignIn={() => setEntrance(value => value + 1)} />} />
        <Route path="/admin" element={personalAccess ? <Navigate to="/" replace /> : <ProtectedRoute initialSession={initialSession} onInitialSessionUsed={consumeInitialSession}><AreaContent fullscreen><AdminPage /></AreaContent></ProtectedRoute>} />
        <Route path="/*" element={personalAccess ? <AreaContent fullscreen><AppPage /></AreaContent> : <ProtectedRoute initialSession={initialSession} onInitialSessionUsed={consumeInitialSession}><AccountWorkspace /></ProtectedRoute>} />
      </Routes>
    </BeeLoader>
  )
}

function subscribeToConnection(refresh: () => void) {
  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  return () => {
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', refresh)
  }
}

export default function App() {
  const online = useSyncExternalStore(subscribeToConnection, () => navigator.onLine, () => true)
  useEffect(() => {
    if (!online) useAuthStore.getState().clearAuth()
  }, [online])
  if (!online) return <main className="module-page"><h1>Você está offline</h1><p>Reconecte para consultar ou salvar dados.</p></main>

  return <BrowserRouter><Routes>
    <Route path="/proposta" element={<AreaContent fullscreen><PublicProposalPage /></AreaContent>} />
    <Route path="/*" element={<AppStartup />} />
  </Routes></BrowserRouter>
}
