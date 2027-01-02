import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse({ error: 'Server configuration is incomplete.' }, 500)
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return jsonResponse({ error: 'Missing Authorization header.' }, 401)
  }

  // Verify caller identity using the caller's JWT
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const {
    data: { user: caller },
    error: authError,
  } = await userClient.auth.getUser()

  if (authError || !caller) {
    return jsonResponse({ error: 'Invalid or expired authentication token.' }, 401)
  }

  // Use service role only on the server after verifying caller is admin
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: callerRoleRow, error: callerRoleError } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', caller.id)
    .maybeSingle()

  if (callerRoleError) {
    return jsonResponse({ error: 'Unable to verify caller permissions.' }, 500)
  }

  if (callerRoleRow?.role !== 'admin') {
    return jsonResponse({ error: 'Only administrators can delete member accounts.' }, 403)
  }

  let payload: { user_id?: unknown }
  try {
    payload = await req.json()
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  const userId = typeof payload.user_id === 'string' ? payload.user_id.trim() : ''
  if (!UUID_REGEX.test(userId)) {
    return jsonResponse({ error: 'A valid user_id UUID is required.' }, 400)
  }

  if (userId === caller.id) {
    return jsonResponse({ error: 'You cannot delete your own account.' }, 400)
  }

  // Load target metadata before deletion for safety checks and audit logging
  const [profileRes, roleRes] = await Promise.all([
    adminClient.from('profiles').select('id, full_name, email').eq('id', userId).maybeSingle(),
    adminClient.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
  ])

  const targetProfile = profileRes.data
  const targetRole = roleRes.data?.role ?? null

  const { data: authUserData, error: getAuthErr } = await adminClient.auth.admin.getUserById(userId)
  if (!targetProfile && (getAuthErr || !authUserData?.user)) {
    return jsonResponse({ error: 'Member account not found.' }, 404)
  }

  // Prevent deleting the last remaining admin account
  if (targetRole === 'admin') {
    const { count: adminCount, error: adminCountError } = await adminClient
      .from('user_roles')
      .select('user_id', { count: 'exact', head: true })
      .eq('role', 'admin')

    if (adminCountError) {
      return jsonResponse({ error: 'Unable to verify remaining administrator count.' }, 500)
    }

    if ((adminCount ?? 0) <= 1) {
      return jsonResponse({ error: 'Cannot delete the last remaining admin account.' }, 400)
    }
  }

  // Check tables with ON DELETE RESTRICT foreign keys to public.profiles(id)
  const restrictChecks = [
    { table: 'tasks', column: 'created_by', label: 'task(s) created' },
    { table: 'bugs', column: 'reported_by', label: 'bug report(s)' },
    { table: 'test_cases', column: 'created_by', label: 'test case(s)' },
    { table: 'test_executions', column: 'tester_id', label: 'test execution(s)' },
    { table: 'evaluations', column: 'evaluator_id', label: 'evaluation(s) authored' },
    { table: 'announcements', column: 'created_by', label: 'announcement(s)' },
  ] as const

  const counts = await Promise.all(
    restrictChecks.map(async (check) => {
      const { count, error } = await adminClient
        .from(check.table)
        .select('id', { count: 'exact', head: true })
        .eq(check.column, userId)
      if (error) {
        return { label: check.label, count: 0, error: error.message }
      }
      return { label: check.label, count: count ?? 0, error: null }
    })
  )

  const checkError = counts.find((c) => c.error)
  if (checkError) {
    return jsonResponse(
      { error: `Unable to verify linked records for ${checkError.label}.` },
      500
    )
  }

  const blockers = counts.filter((c) => c.count > 0).map((c) => `${c.count} ${c.label}`)
  if (blockers.length > 0) {
    return jsonResponse(
      {
        error: `Cannot permanently delete this member because they have linked records (${blockers.join(', ')}). Deactivate their account instead to preserve project history.`,
      },
      409
    )
  }

  // Delete from auth.users (cascades to public.profiles, user_roles, assignments, logs, etc.)
  const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId)
  if (deleteErr) {
    return jsonResponse(
      {
        error:
          deleteErr.message ||
          'Database constraints prevented deleting this account. Deactivate the member instead.',
      },
      409
    )
  }

  const deletedEmail = targetProfile?.email ?? authUserData?.user?.email ?? null
  const deletedName = targetProfile?.full_name ?? null

  // Best-effort audit log entry (account is already deleted)
  await adminClient.from('audit_logs').insert({
    actor_id: caller.id,
    action: 'account.deleted',
    entity_type: 'profiles',
    entity_id: userId,
    metadata: {
      email: deletedEmail,
      full_name: deletedName,
      role: targetRole,
    },
  })

  return jsonResponse({
    deleted: true,
    user_id: userId,
    email: deletedEmail,
    full_name: deletedName,
  })
})
