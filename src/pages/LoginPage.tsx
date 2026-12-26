import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Alert } from '@/components/ui/Feedback'
import { getHomeRouteForRole, useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
})

const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.'),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})

type AuthMode = 'signin' | 'signup'

export function LoginPage() {
  const { signInWithPassword, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromPath = (location.state as { from?: string } | null)?.from

  const [mode, setMode] = useState<AuthMode>('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setFieldErrors({})
    setFormError(null)
    setSuccessMessage(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFieldErrors({})
    setFormError(null)
    setSuccessMessage(null)

    if (mode === 'signin') {
      const parsed = signInSchema.safeParse({ email, password })
      if (!parsed.success) {
        const nextErrors: Record<string, string> = {}
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? '')
          if (key) nextErrors[key] = issue.message
        }
        setFieldErrors(nextErrors)
        return
      }

      setSubmitting(true)
      try {
        const { error } = await signInWithPassword(parsed.data.email, parsed.data.password)
        if (error) {
          setFormError(error)
          return
        }

        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) {
          setFormError('Unable to verify signed-in session.')
          return
        }

        const { data: roleRow } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', user.id)
          .maybeSingle()

        const role = roleRow?.role ?? null
        const target =
          fromPath &&
          fromPath !== '/login' &&
          fromPath !== '/' &&
          (role === 'admin' || role === 'mentor' || !fromPath.startsWith('/admin'))
            ? fromPath
            : getHomeRouteForRole(role)

        navigate(target, { replace: true })
      } finally {
        setSubmitting(false)
      }
      return
    }

    const parsed = signUpSchema.safeParse({ fullName, email, password })
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '')
        if (key) nextErrors[key] = issue.message
      }
      setFieldErrors(nextErrors)
      return
    }

    setSubmitting(true)
    try {
      const { error, needsEmailConfirmation } = await signUp(parsed.data)
      if (error) {
        setFormError(error)
        return
      }

      if (needsEmailConfirmation) {
        setSuccessMessage(
          'Account created. Check your inbox to verify your email address before signing in.'
        )
        setMode('signin')
        setPassword('')
      } else {
        navigate('/intern', { replace: true })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f6f9] p-6">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="lg" />
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/85 shadow-[0_4px_20px_rgba(15,23,42,0.05)] p-6 sm:p-7 space-y-5">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {mode === 'signin'
                ? 'Enter your credentials to continue'
                : 'Register for an intern account'}
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`h-8.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`h-8.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          {formError && (
            <Alert tone="danger" title="Authentication error">
              {formError}
            </Alert>
          )}

          {successMessage && (
            <Alert tone="success" title="Account created">
              {successMessage}
            </Alert>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <Input
                label="Full name"
                name="fullName"
                type="text"
                autoComplete="name"
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                error={fieldErrors.fullName}
                leftElement={<User className="h-4 w-4" />}
              />
            )}

            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
              leftElement={<Mail className="h-4 w-4" />}
            />

            <Input
              label="Password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              leftElement={<Lock className="h-4 w-4" />}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            <Button type="submit" size="lg" className="w-full" isLoading={submitting}>
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} Sai Shree Visionary · SSV Intern Hub
        </p>
      </div>
    </div>
  )
}
