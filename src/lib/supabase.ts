import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { env, isSupabaseConfigured } from './env'

if (!isSupabaseConfigured) {
  throw new Error(
    'Missing Supabase configuration. Copy .env.example to .env.local and set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
  )
}

export const supabase = createClient<Database>(
  env.supabaseUrl,
  env.supabasePublishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'ssv-intern-hub-auth',
    },
  }
)

export const STORAGE_BUCKETS = {
  INTERN_DOCUMENTS: 'intern-documents',
  TASK_SUBMISSIONS: 'task-submissions',
  TASK_RESOURCES: 'task-resources',
  CERTIFICATES: 'certificates',
  AVATARS: 'avatars',
  BUG_EVIDENCE: 'bug-evidence',
  TEST_EVIDENCE: 'test-evidence',
  LEAVE_DOCUMENTS: 'leave-documents',
  COMPANY_ASSETS: 'company-assets',
} as const

export type StorageBucketName = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS]

export async function uploadPrivateFile(
  bucket: StorageBucketName,
  path: string,
  file: File
): Promise<{ path: string | null; error: string | null }> {
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: true,
    contentType: file.type || undefined,
  })
  if (error) return { path: null, error: error.message }
  return { path, error: null }
}

export async function getPrivateSignedUrl(
  bucket: StorageBucketName,
  path: string,
  expiresInSeconds = 300
): Promise<string | null> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds)
  if (error || !data) return null
  return data.signedUrl
}
