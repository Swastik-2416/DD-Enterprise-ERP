import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { MobileBottomNav } from './MobileBottomNav'
import { OfflineBanner } from '@/components/common/OfflineBanner'

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const location = useLocation()

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)')
    const close = () => setSidebarOpen(false)
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (desktop.matches) setSidebarCollapsed(false)
        else setSidebarOpen(true)
        requestAnimationFrame(() => document.getElementById('module-search')?.focus())
      }
    }
    desktop.addEventListener('change', close)
    window.addEventListener('keydown', handleKey)
    return () => {
      desktop.removeEventListener('change', close)
      window.removeEventListener('keydown', handleKey)
    }
  }, [])

  return (
    <div className="flex h-dvh bg-background overflow-hidden">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed && !sidebarOpen}
        onToggleCollapse={() => setSidebarCollapsed(c => !c)}
      />

      <div inert={sidebarOpen} className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <OfflineBanner />
        <TopBar onMenuClick={() => setSidebarOpen(true)} />

        <main key={location.pathname} className="flex-1 overflow-y-auto">
          <div className="p-3 lg:p-6 pb-24 md:pb-6 max-w-[1600px] mx-auto">
            <Outlet />
          </div>
        </main>

        <MobileBottomNav onMenuClick={() => setSidebarOpen(true)} />
      </div>
    </div>
  )
}

