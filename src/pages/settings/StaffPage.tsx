import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@/components/shared/PageHeader'
import { useAuth } from '@/contexts/AuthContext'
import { operations, supabase } from '@/lib/supabase'
import type { Profile } from '@/types/database.types'

export function StaffPage() {
  const { user, isManager } = useAuth()
  const [busy, setBusy] = useState(false)
  const staff = useQuery({
    enabled: isManager,
    queryKey: ['staff', user?.company_id],
    queryFn: async () => {
      const [people, pending] = await Promise.all([
        supabase.from('profiles').select('id,full_name,email,is_active,role').order('full_name'),
        operations.from('staff_invitations').select('*').order('expires_at'),
      ])
      if (people.error || pending.error) throw people.error || pending.error
      return { people: people.data as Profile[], pending: pending.data }
    },
  })
  if (!isManager || !user) return <Navigate to="/" replace />

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      await staff.refetch()
      setBusy(false)
    }
  }

  async function send(email: string) {
    const { error } = await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: window.location.origin + '/' },
    })
    if (error) throw new Error('Invitation saved but email delivery failed. ' + error.message)
    toast.success('Sign-in link requested. Ask the employee to check their email.')
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <PageHeader title="Staff accounts" icon={Users} subtitle="Accountants can review records and prepare sales documents. Managers approve and post." />
      <form className="bg-surface border border-outline-variant rounded-xl p-4 space-y-3" onSubmit={event => {
        event.preventDefault()
        const form = event.currentTarget
        const fields = new FormData(form)
        const email = String(fields.get('email')).trim().toLowerCase()
        const full_name = String(fields.get('name')).trim()
        if (!full_name) return toast.error('Enter the employee name.')
        if (staff.data?.people.some(p => p.email.toLowerCase() === email)) return toast.error('This account already exists.')
        void run(async () => {
          const { error } = await operations.from('staff_invitations').insert({ email, full_name, company_id: user.company_id })
          if (error) throw error
          form.reset()
          await send(email)
        })
      }}>
        <h2 className="font-semibold">Invite an accountant</h2>
        <div className="grid sm:grid-cols-[1fr_1fr_auto] items-end gap-3 text-sm">
          <label>Full name<input required name="name" className="erp-field mt-1" /></label>
          <label>Work email<input required name="email" type="email" className="erp-field mt-1" /></label>
          <button className="erp-primary" disabled={busy || !staff.data}>Send invitation</button>
        </div>
        <p className="text-xs text-on-surface-variant">Access starts after email verification. Invitations expire in seven days. Resend a link if delivery fails.</p>
      </form>
      <div className="bg-surface border border-outline-variant rounded-xl divide-y divide-outline-variant text-sm">
        {staff.isLoading && <p className="p-4">Loading accounts…</p>}
        {staff.error && <button className="p-4" onClick={() => staff.refetch()}>Unable to load accounts. Retry</button>}
        {staff.data?.people.map(p => (
          <div key={p.id} className="flex items-center flex-wrap gap-3 p-4">
            <div className="w-full sm:flex-1 break-words min-w-0"><strong>{p.full_name}</strong><p>{p.email}</p></div>
            <span className="capitalize">{p.role} · {p.is_active ? 'Active' : 'Disabled'}</span>
            {p.role === 'accountant' && <button disabled={busy} className="doc-action" onClick={() => {
              if (p.is_active && !confirm('Disable ERP access for ' + p.full_name + '?')) return
              void run(async () => {
                const { error } = await operations.rpc('set_staff_active', { staff: p.id, enabled: !p.is_active })
                if (error) throw error
              })
            }}>{p.is_active ? 'Deactivate' : 'Reactivate'}</button>}
          </div>
        ))}
        {staff.data?.pending.map(p => (
          <div key={p.email} className="flex items-center flex-wrap gap-3 p-4">
            <div className="w-full sm:flex-1 break-words min-w-0"><strong>{p.full_name}</strong><p>{p.email}</p></div>
            {new Date(p.expires_at) <= new Date() ? 'Expired' : <>
              Pending
              <button disabled={busy} className="doc-action" onClick={() => run(() => send(p.email))}>Resend</button>
            </>}
            <button disabled={busy} className="doc-action" onClick={() => run(async () => {
              const { error } = await operations.from('staff_invitations').delete().eq('email', p.email)
              if (error) throw error
            })}>Revoke</button>
          </div>
        ))}
      </div>
    </div>
  )
}
