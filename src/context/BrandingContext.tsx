import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '@/context/AuthContext'
import { STORAGE_BUCKETS, getPrivateSignedUrl, supabase } from '@/lib/supabase'

export interface BrandingConfig {
  company_name: string
  app_name: string
  short_name: string
  primary_color: string
  secondary_color: string
  logo_path?: string | null
}

const DEFAULT_BRANDING: BrandingConfig = {
  company_name: 'Sai Shree Visionary Integrated Media',
  app_name: 'SSV Intern Hub',
  short_name: 'SSV',
  primary_color: '#db5800',
  secondary_color: '#1e1b4b',
  logo_path: null,
}

interface BrandingContextValue {
  branding: BrandingConfig
  logoUrl: string | null
  refreshBranding: () => Promise<void>
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  logoUrl: null,
  refreshBranding: async () => {},
})

export function BrandingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)

  const loadBranding = useCallback(async () => {
    if (!user) {
      setLogoUrl(null)
      return
    }
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'branding')
      .maybeSingle()

    if (error || !data?.value || typeof data.value !== 'object') return

    const next = {
      ...DEFAULT_BRANDING,
      ...(data.value as Partial<BrandingConfig>),
    }
    setBranding(next)

    if (next.app_name) {
      document.title = `${next.app_name} — ${next.company_name}`
    }
    if (next.primary_color && /^#[0-9a-fA-F]{6}$/.test(next.primary_color)) {
      const hex = next.primary_color
      const r = parseInt(hex.slice(1, 3), 16)
      const g = parseInt(hex.slice(3, 5), 16)
      const b = parseInt(hex.slice(5, 7), 16)
      const darken = (v: number) => Math.max(0, Math.round(v * 0.85))
      const lighten = (v: number, mix = 0.9) => Math.min(255, Math.round(v + (255 - v) * mix))
      const toHex = (nr: number, ng: number, nb: number) =>
        `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`
      document.documentElement.style.setProperty('--color-brand-600', hex)
      document.documentElement.style.setProperty('--color-brand-700', toHex(darken(r), darken(g), darken(b)))
      document.documentElement.style.setProperty('--color-brand-50', toHex(lighten(r, 0.92), lighten(g, 0.92), lighten(b, 0.92)))
      document.documentElement.style.setProperty('--color-brand-100', toHex(lighten(r, 0.84), lighten(g, 0.84), lighten(b, 0.84)))
    }

    if (next.logo_path) {
      const signed = await getPrivateSignedUrl(STORAGE_BUCKETS.COMPANY_ASSETS, next.logo_path, 3600)
      setLogoUrl(signed)
    } else {
      setLogoUrl(null)
    }
  }, [user])

  useEffect(() => {
    void loadBranding()
  }, [loadBranding])

  const value = useMemo<BrandingContextValue>(
    () => ({
      branding,
      logoUrl,
      refreshBranding: loadBranding,
    }),
    [branding, logoUrl, loadBranding]
  )

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>
}

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext)
}
