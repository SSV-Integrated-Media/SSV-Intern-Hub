/**
 * Normalizes and validates required frontend Supabase environment variables.
 * Only public/publishable keys may ever be referenced here.
 */
function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '')
  return trimmed.replace(/\/rest\/v1$/i, '')
}

export const env = {
  supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL),
  supabasePublishableKey: (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    import.meta.env.VITE_SUPABASE_ANON_KEY ??
    ''
  ).trim(),
}

export const isSupabaseConfigured =
  env.supabaseUrl.length > 0 && env.supabasePublishableKey.length > 0
