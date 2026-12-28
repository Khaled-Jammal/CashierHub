import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  const authorization = request.headers.get('Authorization')
  const token = authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return jsonResponse({ error: 'Sign in as the super admin first.' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Password reset is not configured on the server.' }, 500)
  }

  const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: authData, error: authError } = await authClient.auth.getUser(token)
  if (authError || !authData.user) return jsonResponse({ error: 'Your sign-in session is invalid or expired.' }, 401)

  const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: caller, error: callerError } = await adminClient
    .from('profiles')
    .select('role,account_status')
    .eq('id', authData.user.id)
    .maybeSingle()
  if (callerError) return jsonResponse({ error: callerError.message }, 500)
  if (caller?.role !== 'super_admin' || caller.account_status !== 'approved') {
    return jsonResponse({ error: 'Only the approved super admin can reset account passwords.' }, 403)
  }

  let body: { targetUserId?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'A target account is required.' }, 400)
  }
  const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId : ''
  if (!targetUserId) return jsonResponse({ error: 'A target account is required.' }, 400)

  const { data: target, error: targetError } = await adminClient
    .from('profiles')
    .select('id,email,display_name,username')
    .eq('id', targetUserId)
    .maybeSingle()
  if (targetError) return jsonResponse({ error: targetError.message }, 500)
  if (!target?.email) return jsonResponse({ error: 'The selected account has no email address.' }, 404)

  const temporaryPassword = `${crypto.randomUUID().replaceAll('-', '')}aA7!`
  const { error: markError } = await adminClient
    .from('profiles')
    .update({ must_change_password: true, updated_at: new Date().toISOString() })
    .eq('id', targetUserId)
  if (markError) return jsonResponse({ error: markError.message }, 500)

  const { error: passwordError } = await adminClient.auth.admin.updateUserById(targetUserId, {
    password: temporaryPassword,
  })
  if (passwordError) {
    await adminClient.from('profiles').update({ must_change_password: false }).eq('id', targetUserId)
    return jsonResponse({ error: passwordError.message }, 400)
  }

  return jsonResponse({
    temporaryPassword,
    email: target.email,
    name: target.display_name || target.username || '—',
  })
})
