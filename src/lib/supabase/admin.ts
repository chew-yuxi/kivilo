import { createClient } from '@supabase/supabase-js'

/// Temporary Auth Admin wrapper retained strictly for the Auth migration transition
/// between Milestone 2 (R2 storage) and Milestone 3 (self-hosted Auth).
export function supabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set')
  }
  return createClient(url, key, { auth: { persistSession: false } })
}
