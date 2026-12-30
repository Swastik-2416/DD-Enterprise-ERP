import React, { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SetPassword } from '@/pages/auth/SetPassword'
import toast from 'react-hot-toast'
import type { Session } from '@supabase/supabase-js'
import { operations, supabase } from '@/lib/supabase'
import type { Role } from '@/lib/constants'

// ─── Mock auth for prototype (when Supabase isn't configured) ─────────────────
const USE_MOCK_AUTH = import.meta.env.VITE_SUPABASE_URL === 'https://your-project.supabase.co'

export interface AuthUser {
  id: string
  email: string
  full_name: string
  role: Role
  company_id: string
  phone?: string
  designation?: string
  avatar_url?: string
}

interface AuthContextValue {
  user: AuthUser | null
  session: Session | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  updateProfile: (updates: Partial<AuthUser>) => Promise<{ error: string | null }>
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ error: string | null }>
  isManager: boolean
  isAccountant: boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Mock users for prototype demo
const MOCK_USERS: Record<string, { password: string; user: AuthUser }> = {
  'manager@ddblocks.com': {
    password: 'manager123',
    user: {
      id: 'user-1',
      email: 'manager@ddblocks.com',
      full_name: 'Sayan Dey',
      role: 'manager',
      company_id: 'co-1',
      phone: '+91 98301 24567',
      designation: 'General Manager & Plant Head',
    },
  },
  'accountant@ddblocks.com': {
    password: 'accountant123',
    user: {
      id: 'user-2',
      email: 'accountant@ddblocks.com',
      full_name: 'Priya Sharma',
      role: 'accountant',
      company_id: 'co-1',
      phone: '+91 98302 98765',
      designation: 'Senior Plant Accountant',
    },
  },
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const cache = useQueryClient()
  const previousId = useRef<string | undefined>(undefined)
  const [settingPassword, setSettingPassword] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (USE_MOCK_AUTH) {
      // Restore mock session from localStorage
      const stored = localStorage.getItem('dd_erp_mock_user')
      if (stored) {
        try { setUser(JSON.parse(stored)) } catch {}
      }
      setLoading(false)
      return
    }

    // Do not await database calls while Supabase holds its auth lock.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      if (!next || previousId.current !== next.user.id) {
        previousId.current = next?.user.id
        setSettingPassword(false)
        setUser(null)
        setLoading(Boolean(next))
        cache.clear()
      }
      if (event === 'PASSWORD_RECOVERY') {
        setSettingPassword(true)
        if (next) localStorage.setItem('erp-activity:' + next.user.id, String(Date.now()))
      }
      setSession(next)
    })
    return () => subscription.unsubscribe()
  }, [cache])

  const accountId = session?.user.id
  const accountEmail = session?.user.email
  const googleAccount = session?.user.app_metadata.provider === 'google'
  useEffect(() => {
    if (!accountId) return
    let active = true
    async function load() {
      const read = () => supabase.from('profiles').select('*').eq('id', accountId!).maybeSingle()
      let result = await read()
      if (!active) return
      if (!result.error && !result.data) {
        const claim = await operations.rpc('claim_staff_invitation', {})
        if (!active) return
        if (claim.data) {
          localStorage.setItem('erp-activity:' + accountId, String(Date.now()))
          if (!googleAccount) setSettingPassword(true)
        }
        result = await read()
      }
      if (!active) return
      const profile = result.data as (AuthUser & { is_active: boolean }) | null
      if (!profile?.is_active || !profile.company_id) {
        toast.error(result.error ? 'Unable to load your profile. Try signing in again.' : 'No active staff account. Contact your manager.')
        setLoading(false)
        await supabase.auth.signOut({ scope: 'local' })
        return
      }
      setUser({ ...profile, email: accountEmail || profile.email })
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [accountId, accountEmail, googleAccount, cache])

  const signOut = useCallback(async () => {
    setUser(null)
    cache.clear()
    if (USE_MOCK_AUTH) {
      localStorage.removeItem('dd_erp_mock_user')
      return
    }
    await supabase.auth.signOut({ scope: 'local' })
    setSession(null)
  }, [cache])

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    const key = 'erp-activity:' + userId
    const limit = 30 * 60 * 1000
    let last = Number(localStorage.getItem(key)) || Date.now()
    let stopped = false
    const expire = (message: string) => {
      if (stopped) return
      stopped = true
      toast(message)
      void signOut()
    }
    function check() {
      last = Math.max(last, Number(localStorage.getItem(key)) || 0)
      if (Date.now() - last >= limit) expire('Signed out after 30 minutes of inactivity.')
    }
    function activity() {
      check()
      if (!stopped && Date.now() - last >= 1000) {
        last = Date.now()
        localStorage.setItem(key, String(last))
      }
    }
    if (!localStorage.getItem(key)) localStorage.setItem(key, String(last))
    check()
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    for (const event of events) window.addEventListener(event, activity, { passive: true })
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 5000)
    const refresh = window.setInterval(async () => {
      if (USE_MOCK_AUTH || stopped || !navigator.onLine) return
      const { data, error } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle()
      if (!error && !data) expire('Your staff account has been disabled.')
    }, 60000)
    return () => {
      stopped = true
      clearInterval(timer)
      clearInterval(refresh)
      document.removeEventListener('visibilitychange', check)
      for (const event of events) window.removeEventListener(event, activity)
    }
  }, [userId, signOut])

  async function signIn(email: string, password: string): Promise<{ error: string | null }> {
    if (USE_MOCK_AUTH) {
      const mock = MOCK_USERS[email.toLowerCase()]
      if (!mock || mock.password !== password) {
        return { error: 'Invalid email or password' }
      }
      localStorage.setItem('erp-activity:' + mock.user.id, String(Date.now()))
      setUser(mock.user)
      localStorage.setItem('dd_erp_mock_user', JSON.stringify(mock.user))
      return { error: null }
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (data.user) localStorage.setItem('erp-activity:' + data.user.id, String(Date.now()))
    return { error: error?.message ?? null }
  }

  async function updateProfile(updates: Partial<AuthUser>): Promise<{ error: string | null }> {
    if (!user) return { error: 'No active user session' }

    const updatedUser: AuthUser = {
      ...user,
      ...updates,
    }

    if (USE_MOCK_AUTH) {
      setUser(updatedUser)
      localStorage.setItem('dd_erp_mock_user', JSON.stringify(updatedUser))
      // Update in mock table
      if (MOCK_USERS[user.email.toLowerCase()]) {
        MOCK_USERS[user.email.toLowerCase()].user = updatedUser
      }
      return { error: null }
    }

    try {
      const { error: profileErr } = await (supabase
        .from('profiles') as any)
        .update({
          full_name: updatedUser.full_name,
          phone: updatedUser.phone,
          designation: updatedUser.designation,
          avatar_url: updatedUser.avatar_url || null,
        })
        .eq('id', user.id).select('id').single()

      if (profileErr) return { error: profileErr.message }

      if (updates.email && updates.email !== user.email) {
        const { error: emailErr } = await supabase.auth.updateUser({ email: updates.email })
        if (emailErr) return { error: emailErr.message }
      }

      setUser(updatedUser)
      return { error: null }
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to update profile' }
    }
  }

  async function changePassword(currentPassword: string, newPassword: string): Promise<{ error: string | null }> {
    if (!user) return { error: 'No active user session' }

    if (USE_MOCK_AUTH) {
      const savedPass = localStorage.getItem(`dd_erp_mock_pass_${user.email}`) ||
        MOCK_USERS[user.email.toLowerCase()]?.password ||
        'manager123'

      if (currentPassword !== savedPass) {
        return { error: 'Current password does not match' }
      }

      if (newPassword.length < 6) {
        return { error: 'New password must be at least 6 characters' }
      }

      localStorage.setItem(`dd_erp_mock_pass_${user.email}`, newPassword)
      if (MOCK_USERS[user.email.toLowerCase()]) {
        MOCK_USERS[user.email.toLowerCase()].password = newPassword
      }
      return { error: null }
    }

    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      })
      if (signInErr) {
        return { error: 'Current password is incorrect' }
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (updateErr) {
        return { error: updateErr.message }
      }

      return { error: null }
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to update password' }
    }
  }

  if (settingPassword && session) {
    return <SetPassword done={() => {
      setSettingPassword(false)
      toast.success('Password saved')
    }} />
  }

  const value: AuthContextValue = {
    user,
    session,
    loading,
    signIn,
    signOut,
    updateProfile,
    changePassword,
    isManager: user?.role === 'manager',
    isAccountant: user?.role === 'accountant',
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
