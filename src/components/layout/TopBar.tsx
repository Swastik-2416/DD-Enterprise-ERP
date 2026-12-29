import { Menu, Bell, LogOut, User } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useNavigate, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import { useNotifications } from '@/contexts/NotificationContext'
import { NotificationCenter } from '@/components/notifications/NotificationCenter'

interface TopBarProps {
  onMenuClick: () => void
  title?: string
}

export function TopBar({ onMenuClick, title }: TopBarProps) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { unreadCount } = useNotifications()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  useEffect(() => {
    if (!dropdownOpen && !notifOpen) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false)
        setNotifOpen(false)
      }
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [dropdownOpen, notifOpen])

  async function handleSignOut() {
    await signOut()
    navigate('/login')
  }

  return (
    <header className="h-16 glass sticky top-0 z-20 flex items-center justify-between px-4 lg:px-6 shrink-0 transition-shadow duration-200 hover:shadow-sm">
      <div className="flex items-center gap-4">
        <button
          aria-label="Open menu"
          onClick={onMenuClick}
          className="lg:hidden p-2 hover:bg-surface-container rounded-lg transition-colors"
        >
          <Menu className="h-5 w-5 text-on-surface-variant" />
        </button>
        {title && (
          <h1 className="text-lg font-semibold text-on-surface">{title}</h1>
        )}
      </div>

      <div className="flex items-center gap-2">
        {/* Notification Bell with unread counter */}
        <div className="relative">
          <button
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 hover:bg-surface-container rounded-lg transition-colors text-on-surface-variant"
            title="Notifications & Operational Alerts"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white shadow-xs animate-pulse">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <NotificationCenter
            isOpen={notifOpen}
            onClose={() => setNotifOpen(false)}
          />
        </div>

        {/* User menu */}
        <div className="relative">
          <button
            aria-label="Account menu"
            aria-expanded={dropdownOpen}
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-3 py-2 hover:bg-surface-container rounded-lg transition-colors"
          >
            <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center">
              {user?.avatar_url ? <img src={user.avatar_url} alt="" className="rounded-full" /> : <User className="h-4 w-4 text-white" />}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-sm font-medium text-on-surface leading-none">{user?.full_name}</p>
              <p className="text-xs text-outline capitalize">{user?.role}</p>
            </div>
          </button>

          {dropdownOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setDropdownOpen(false)} />
              <div className={cn(
                'absolute right-0 top-full mt-1 w-56 bg-surface rounded-xl shadow-ambient border border-outline-variant z-20 py-1.5 overflow-hidden animate-in fade-in-50 zoom-in-95'
              )}>
                <div className="px-4 py-2.5 border-b border-outline-variant bg-surface-container/30">
                  <p className="text-sm font-bold text-on-surface">{user?.full_name}</p>
                  <p className="text-xs text-outline truncate">{user?.email}</p>
                  <span className={cn(
                    'inline-block text-[10px] px-2 py-0.5 rounded-full mt-1 font-semibold uppercase tracking-wider',
                    user?.role === 'manager' ? 'bg-primary/10 text-primary' : 'bg-amber-100 text-amber-700'
                  )}>
                    {user?.role === 'manager' ? 'Manager' : 'Accountant'}
                  </span>
                </div>

                <div className="py-1">
                  <Link
                    to="/profile"
                    onClick={() => setDropdownOpen(false)}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-on-surface hover:bg-surface-container transition-colors"
                  >
                    <User className="h-4 w-4 text-primary" />
                    <span>My Profile & Security</span>
                  </Link>
                  {user?.role === 'manager' && (
                    <Link to="/settings/staff" onClick={() => setDropdownOpen(false)}
                      className="block px-4 py-2 text-xs font-medium hover:bg-surface-container">
                      Staff accounts
                    </Link>
                  )}
                </div>

                <div className="border-t border-outline-variant pt-1">
                  <button
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
