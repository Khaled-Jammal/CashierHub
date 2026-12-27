import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY')
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey)

export const CASHIERHUB_INTERNAL_DOMAIN = 'cashierhub.local'

export function toSupabaseAuthIdentifier(value) {
  const identifier = String(value || '').trim()
  if (!identifier) return ''
  if (identifier.includes('@')) return identifier.toLowerCase()
  return `${identifier.toLowerCase()}@${CASHIERHUB_INTERNAL_DOMAIN}`
}
