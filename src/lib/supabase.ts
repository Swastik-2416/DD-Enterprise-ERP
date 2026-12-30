import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase environment variables. Copy .env.example to .env.local and fill in your project credentials.'
  )
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
})

// Supply the relationship metadata required by supabase-js for the typed operations here.
type Operations = {
  public: {
    Tables: Pick<Database['public']['Tables'], 'sales_returns' | 'staff_invitations' | 'sales_documents'>
    Views: Record<never, never>
    Functions: Database['public']['Functions']
  }
}
export const operations = supabase as unknown as import('@supabase/supabase-js').SupabaseClient<Operations>

// Check on click so a disabled provider never sends staff to a raw Auth error page.
export async function signInWithGoogle() {
  const settings = await fetch(new URL('/auth/v1/settings', supabaseUrl), {
    headers: { apikey: supabaseAnonKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!settings.ok) throw new Error('Auth settings unavailable')
  if (!(await settings.json()).external?.google) {
    return 'Google sign-in is not enabled yet. Please use your email and password.'
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + '/' },
  })
  if (error) throw error
}
