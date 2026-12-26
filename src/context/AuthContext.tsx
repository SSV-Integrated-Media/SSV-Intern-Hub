import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { AppRole, ProfileRow } from '@/types/database'

interface AuthContextValue {
  user: User | null
  session: Session | null
  profile: ProfileRow | null
  role: AppRole | null
  isLoading: boolean
  profileError: string | null
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (params: {
    email: string
    password: string
    fullName: string
  }) => Promise<{ error: string | null; needsEmailConfirmation: boolean }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [role, setRole] = useState<AppRole | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  const fetchUserProfileAndRole = useCallback(async (userId: string) => {
    setProfileError(null)
    const [profileRes, roleRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
    ])

    if (profileRes.error) {
      setProfileError(profileRes.error.message)
      setProfile(null)
    } else {
      setProfile(profileRes.data)
    }

    if (roleRes.error) {
      setProfileError((prev) => prev ?? roleRes.error.message)
      setRole(null)
    } else {
      setRole(roleRes.data?.role ?? null)
    }
  }, [])

  useEffect(() => {
    let active = true

    const init = async () => {
      try {
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession()

        if (!active) return
        setSession(initialSession)
        setUser(initialSession?.user ?? null)

        if (initialSession?.user) {
          await fetchUserProfileAndRole(initialSession.user.id)
        }
      } catch (err) {
        if (active) {
          setProfileError(err instanceof Error ? err.message : 'Unable to initialize session.')
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void init()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setUser(nextSession?.user ?? null)

      if (nextSession?.user) {
        setIsLoading(true)
        setTimeout(() => {
          if (!active) return
          void fetchUserProfileAndRole(nextSession.user.id).finally(() => {
            if (active) setIsLoading(false)
          })
        }, 0)
      } else {
        setProfile(null)
        setRole(null)
        setProfileError(null)
        setIsLoading(false)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [fetchUserProfileAndRole])

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })
    return { error: error ? error.message : null }
  }, [])

  const signUp = useCallback(
    async ({ email, password, fullName }: { email: string; password: string; fullName: string }) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { full_name: fullName.trim() } },
      })
      if (error) {
        return { error: error.message, needsEmailConfirmation: false }
      }
      return { error: null, needsEmailConfirmation: Boolean(data.user && !data.session) }
    },
    []
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setUser(null)
    setProfile(null)
    setRole(null)
    setProfileError(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!user) return
    await fetchUserProfileAndRole(user.id)
  }, [user, fetchUserProfileAndRole])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      role,
      isLoading,
      profileError,
      signInWithPassword,
      signUp,
      signOut,
      refreshProfile,
    }),
    [user, session, profile, role, isLoading, profileError, signInWithPassword, signUp, signOut, refreshProfile]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider.')
  return ctx
}

export function getHomeRouteForRole(role: AppRole | null): string {
  switch (role) {
    case 'admin':
    case 'mentor':
      return '/admin'
    case 'developer':
      return '/developer'
    case 'tester':
      return '/tester'
    case 'intern':
      return '/intern'
    default:
      return '/unauthorized'
  }
}

export function isAdminRole(role: AppRole | null): boolean {
  return role === 'admin' || role === 'mentor'
}
