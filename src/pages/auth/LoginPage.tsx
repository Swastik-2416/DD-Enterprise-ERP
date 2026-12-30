import { useState } from 'react'
import { signInWithGoogle, supabase } from '@/lib/supabase'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, AlertCircle } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

export function LoginPage() {
  const { signIn, user, loading: restoring } = useAuth()
  const [reset, setReset] = useState(false)
  const [sent, setSent] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [googleBusy, setGoogleBusy] = useState(false)

  async function handleGoogle() {
    setError('')
    setGoogleBusy(true)
    try {
      const message = await signInWithGoogle()
      if (message) setError(message)
    } catch {
      setError('Could not connect to Google sign-in. Try again or use email and password.')
    } finally {
      setGoogleBusy(false)
    }
  }

  if (user) return <Navigate to="/" replace />

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    if (reset) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' })
      setLoading(false)
      if (error) setError(error.message)
      else setSent(true)
      return
    }
    const { error } = await signIn(email.trim(), password)
    setLoading(false)
    if (error) setError(error)
  }

  const field = 'h-12 w-full rounded-lg border border-outline-variant bg-surface px-3.5 text-base text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none'

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-6">
      <section aria-labelledby="login-title" className="w-full max-w-[420px] rounded-2xl border border-outline-variant/70 bg-surface px-6 py-7 shadow-[0_8px_32px_rgba(46,39,22,0.05)] sm:px-10 sm:py-9">
        <header className="mb-6 border-b border-outline-variant/70 pb-6 text-center">
          <img src="/logo.png" alt="DD Paver" width="1024" height="688" className="mx-auto mb-3 h-auto w-32" />
          <h1 id="login-title" className="text-xl font-bold tracking-[0.08em] text-primary sm:text-2xl">
            DD ENTERPRISE
          </h1>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold">Email</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => { setEmail(e.target.value); setSent(false) }}
              className={field}
            />
          </div>

          {reset ? (
            <p role="status" className="text-sm text-on-surface-variant">
              {sent ? 'If this account exists, check your email for the reset link.' : 'Enter your account email to receive a password reset link.'}
            </p>
          ) : (
            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold">Password</label>
              <div className="relative">
                <input
                  id="login-password"
                  autoComplete="current-password"
                  type={showPwd ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className={field + ' pr-12'}
                />
                <button
                  type="button"
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPwd(!showPwd)}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center text-outline hover:text-primary"
                >
                  {showPwd ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-center gap-2 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
              <AlertCircle className="size-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="pt-1">
            <button type="submit" disabled={loading || restoring || sent || googleBusy}
              className="h-12 w-full rounded-lg bg-primary font-semibold text-on-primary transition-colors hover:bg-primary/90">
              {loading || restoring ? 'Please wait…' : reset ? 'Send reset link' : 'Sign In'}
            </button>
            {!reset && (
              <>
                <div className="my-4 flex items-center gap-3 text-xs text-on-surface-variant" aria-hidden="true">
                  <span className="h-px flex-1 bg-outline-variant" />
                  or
                  <span className="h-px flex-1 bg-outline-variant" />
                </div>
                <button
                  type="button"
                  disabled={loading || restoring || googleBusy}
                  onClick={handleGoogle}
                  className="flex h-12 w-full items-center justify-center gap-3 rounded-lg border border-[#747775] bg-[#f2f2f2] px-3 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#e8e8e8]"
                >
                  <img src="/google-g.png" alt="" className="h-5 w-auto" />
                  {googleBusy ? 'Connecting…' : 'Sign in with Google'}
                </button>
              </>
            )}
            <button type="button" disabled={loading || googleBusy}
              className="mt-3 min-h-11 w-full text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => { setReset(!reset); setSent(false); setError(''); setPassword(''); setShowPwd(false) }}>
              {reset ? 'Back to sign in' : 'Forgot password?'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
