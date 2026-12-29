import { useState } from 'react'
import { supabase } from '@/lib/supabase'

export function SetPassword({ done }: { done: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <main className="min-h-dvh grid place-items-center bg-background p-4">
      <form className="w-full max-w-sm rounded-xl border border-outline-variant bg-surface p-6 space-y-4"
        onSubmit={async event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const password = String(form.get('password'))
          if (password !== form.get('confirm')) return setError('Passwords do not match.')
          setBusy(true)
          const { error } = await supabase.auth.updateUser({ password })
          setBusy(false)
          if (error) setError(error.message)
          else done()
        }}>
        <h1 className="text-xl font-bold">Set your ERP password</h1>
        {['password', 'confirm'].map(name => (
          <label key={name} className="block text-sm">
            {name === 'password' ? 'New password (at least 8 characters)' : 'Confirm password'}
            <input className="erp-field mt-1" name={name} type="password" minLength={8} autoComplete="new-password" required />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <button disabled={busy} className="erp-primary w-full">{busy ? 'Saving…' : 'Save password'}</button>
        <button type="button" className="doc-action w-full" onClick={() => supabase.auth.signOut({ scope: 'local' })}>Sign out</button>
      </form>
    </main>
  )
}
