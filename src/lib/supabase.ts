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
