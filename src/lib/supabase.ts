import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { env, isSupabaseConfigured } from './env'

// Safe placeholder URL only used if env vars are missing so React can mount
// and display a clear configuration screen instead of a blank page.
const clientUrl = isSupabaseConfigured ? env.supabaseUrl : 'https://placeholder.invalid'
const clientKey = isSupabaseConfigured ? env.supabasePublishableKey : 'missing-key'

export const supabase = createClient<Database>(clientUrl, clientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'ssv-intern-hub-auth',
  },
})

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
