import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'

const App = lazy(() => import('../../App'))

function Startup({ failed = false }: { failed?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <main className="grid min-h-dvh place-content-center text-center p-4 bg-background">
      <h1 className="font-bold">DD Enterprise ERP</h1>
      <p role="status" className="my-3 text-sm">
        {failed ? 'The workspace could not open.' : slow ? 'Still connecting. Check your internet connection.' : 'Opening workspace…'}
      </p>
      {(failed || slow) && <button className="erp-primary" onClick={() => window.location.reload()}>Retry</button>}
    </main>
  )
}

class WorkspaceBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <Startup failed /> : this.props.children
  }
}

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  if (loading) return <Startup />
  if (!user) return <Navigate to="/login" replace />
  return (
    <WorkspaceBoundary>
      <Suspense fallback={<Startup />}>
        <App />
      </Suspense>
    </WorkspaceBoundary>
  )
}
