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
  try {
    // Buffer into memory first to prevent Chrome ERR_UPLOAD_FILE_CHANGED / Failed to fetch
    const bytes = await file.arrayBuffer()
    const options = {
      upsert: true,
      contentType: file.type || 'application/octet-stream',
    }

    let result = await supabase.storage.from(bucket).upload(path, bytes, options)

    // Retry once on transient network drop ("Failed to fetch")
    if (result.error && /failed to fetch|network/i.test(result.error.message)) {
      await new Promise((r) => setTimeout(r, 600))
      result = await supabase.storage.from(bucket).upload(path, bytes, options)
    }

    if (result.error) {
      const msg = /failed to fetch/i.test(result.error.message)
        ? 'Could not reach Supabase Storage to upload the file. Check your internet connection or try removing the attachment and resubmitting.'
        : result.error.message
      return { path: null, error: msg }
    }
    return { path, error: null }
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'File upload failed.'
    return {
      path: null,
      error: /failed to fetch/i.test(raw)
        ? 'Network error while uploading file. Please check your connection and try again.'
        : raw,
    }
  }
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
